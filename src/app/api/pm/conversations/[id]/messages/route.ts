export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { getSignedInUserServer } from "@/lib/auth/role";
import { getCanonicalSiteUrl, resolveUserEmailById, sendDayDayPetEmail } from "@/lib/email/resend";
import {
  containsUrl,
  isBlockedBetween,
  loadPmBlocks,
  loadPmConversations,
  loadPmMessages,
  resolveSourceLiveStatus,
  savePmConversations,
  savePmMessages,
  type PmMessage,
} from "@/lib/pm/store";
import { supabaseAdmin } from "@/lib/supabase/admin";

async function resolveUser(req: NextRequest) {
  const cookieUser = await getSignedInUserServer();
  if (cookieUser) return cookieUser;
  const auth = req.headers.get("authorization") || "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  const { data } = await supabaseAdmin().auth.getUser(token).catch(() => ({ data: { user: null } }));
  return data?.user ?? null;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const user = await resolveUser(req);
  if (!user) return NextResponse.json({ error: "請先登入" }, { status: 401 });

  const { id } = await context.params;
  const [allConvs, allMsgs, blocks] = await Promise.all([
    loadPmConversations(),
    loadPmMessages(),
    loadPmBlocks(),
  ]);

  const idx = allConvs.findIndex((c) => c.id === id);
  if (idx === -1) return NextResponse.json({ error: "找不到此對話" }, { status: 404 });

  const conv = allConvs[idx];
  const isOwner = conv.owner_user_id === user.id;
  const isInitiator = conv.initiator_user_id === user.id;
  if (!isOwner && !isInitiator) {
    return NextResponse.json({ error: "你沒有權限查看此對話" }, { status: 403 });
  }

  // Mark unread as 0 for viewer
  if ((isOwner && conv.owner_unread_count > 0) || (isInitiator && conv.initiator_unread_count > 0)) {
    const updated = {
      ...conv,
      owner_unread_count: isOwner ? 0 : conv.owner_unread_count,
      initiator_unread_count: isInitiator ? 0 : conv.initiator_unread_count,
    };
    await savePmConversations(allConvs.map((c, i) => (i === idx ? updated : c)));
  }

  const otherUserId = isOwner ? conv.initiator_user_id : conv.owner_user_id;
  const live = await resolveSourceLiveStatus(conv.source_type, conv.source_id);
  const messages = allMsgs
    .filter((m) => m.conversation_id === id)
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));

  return NextResponse.json(
    {
      ok: true,
      conversation: {
        ...conv,
        other_user_id: otherUserId,
        other_user_label: isOwner ? conv.initiator_label : conv.owner_label,
        is_blocked: isBlockedBetween(blocks, user.id, otherUserId),
        source_status: live.status,
        source_status_label: live.label,
      },
      messages,
      viewerUserId: user.id,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const user = await resolveUser(req);
  if (!user) return NextResponse.json({ error: "請先登入會員，先可以傳送訊息。" }, { status: 401 });

  const { id } = await context.params;
  const payload = (await req.json().catch(() => null)) as { body?: string } | null;
  const text = String(payload?.body || "").trim();
  if (!text) return NextResponse.json({ error: "請輸入訊息內容" }, { status: 400 });
  if (text.length > 1000) return NextResponse.json({ error: "每則訊息上限 1000 字" }, { status: 400 });

  const [allConvs, allMsgs, blocks] = await Promise.all([
    loadPmConversations(),
    loadPmMessages(),
    loadPmBlocks(),
  ]);

  const idx = allConvs.findIndex((c) => c.id === id);
  if (idx === -1) return NextResponse.json({ error: "找不到此對話" }, { status: 404 });

  const conv = allConvs[idx];
  const isOwner = conv.owner_user_id === user.id;
  const isInitiator = conv.initiator_user_id === user.id;
  if (!isOwner && !isInitiator) {
    return NextResponse.json({ error: "你沒有權限在此對話發送訊息" }, { status: 403 });
  }

  const recipientUserId = isOwner ? conv.initiator_user_id : conv.owner_user_id;
  if (isBlockedBetween(blocks, user.id, recipientUserId)) {
    return NextResponse.json({ error: "此對話已被封鎖，無法傳送訊息。" }, { status: 403 });
  }

  const hasLink = containsUrl(text);
  const now = Date.now();

  // Rate limits: general (20 msgs / 10 mins) + new account link throttle (< 24h: max 2 links / hour)
  const tenMinsAgo = now - 10 * 60 * 1000;
  const recentSent = allMsgs.filter(
    (m) => m.sender_user_id === user.id && Date.parse(m.created_at) >= tenMinsAgo,
  ).length;
  if (recentSent >= 20) {
    return NextResponse.json({ error: "傳送訊息太頻密，請稍候片刻再試。" }, { status: 429 });
  }

  const accountAgeMs = user.created_at ? now - Date.parse(user.created_at) : Number.MAX_SAFE_INTEGER;
  if (hasLink && accountAgeMs < 24 * 60 * 60 * 1000) {
    const oneHourAgo = now - 60 * 60 * 1000;
    const recentLinks = allMsgs.filter(
      (m) => m.sender_user_id === user.id && m.has_link && Date.parse(m.created_at) >= oneHourAgo,
    ).length;
    if (recentLinks >= 2) {
      return NextResponse.json(
        { error: "為防止詐騙連結，新註冊帳戶每小時最多傳送 2 條包含網址嘅訊息，請稍後再試。" },
        { status: 429 },
      );
    }
  }

  const senderLabel = isOwner ? conv.owner_label : conv.initiator_label;
  const nowIso = new Date(now).toISOString();
  const msg: PmMessage = {
    id: crypto.randomUUID(),
    conversation_id: conv.id,
    sender_user_id: user.id,
    sender_label: senderLabel,
    body: text,
    has_link: hasLink,
    created_at: nowIso,
  };

  // Smart email notification rules (Item #6):
  // - Merge multiple messages within 15 mins (max 1 email / 15 mins)
  // - If recipient had read the conversation (unread === 0) and a new PM arrives -> send email again
  // - If recipient still has unread messages AND last email was > 60 mins ago -> send reminder email again
  const MERGE_WINDOW_MS = 15 * 60 * 1000;
  const UNREAD_REMINDER_MS = 60 * 60 * 1000;
  const lastEmailAt = isOwner ? conv.last_email_notified_initiator_at : conv.last_email_notified_owner_at;
  const recipientUnreadBefore = isOwner ? (conv.initiator_unread_count || 0) : (conv.owner_unread_count || 0);
  const elapsedSinceEmail = lastEmailAt ? now - Date.parse(lastEmailAt) : Number.MAX_SAFE_INTEGER;
  const shouldEmail =
    !lastEmailAt ||
    (recipientUnreadBefore === 0 && elapsedSinceEmail >= MERGE_WINDOW_MS) ||
    (recipientUnreadBefore > 0 && elapsedSinceEmail >= UNREAD_REMINDER_MS);

  const updatedConv = {
    ...conv,
    last_message_at: nowIso,
    last_message_preview: text.slice(0, 60),
    owner_unread_count: isOwner ? 0 : (conv.owner_unread_count || 0) + 1,
    initiator_unread_count: isInitiator ? 0 : (conv.initiator_unread_count || 0) + 1,
    ...(shouldEmail
      ? isOwner
        ? { last_email_notified_initiator_at: nowIso }
        : { last_email_notified_owner_at: nowIso }
      : {}),
  };

  await Promise.all([
    savePmMessages([...allMsgs, msg].slice(-5000)),
    savePmConversations(allConvs.map((c, i) => (i === idx ? updatedConv : c))),
  ]);

  if (shouldEmail) {
    const recipientEmail = await resolveUserEmailById(recipientUserId);
    if (recipientEmail) {
      const siteUrl = getCanonicalSiteUrl(req.nextUrl.origin);
      void sendDayDayPetEmail({
        to: recipientEmail,
        subject: `【日日寵 DayDayPet】你嘅「${conv.source_title}」收到新站內訊息`,
        heading: `「${conv.source_title}」有新站內訊息`,
        bodyLines: [
          `你好，你喺日日寵有關「${conv.source_title}」嘅對話收到新訊息。`,
          "為保障私隱，電郵唔會顯示對話內容，請登入日日寵查看及回覆。",
          "⚠️ 安全提醒：切勿隨便點擊陌生連結，亦唔好向陌生人轉帳或提供驗證碼。",
        ],
        ctaLabel: "前往查看站內訊息",
        ctaUrl: `${siteUrl}/messages?c=${encodeURIComponent(conv.id)}`,
      }).catch(() => {});
    }
  }

  return NextResponse.json({ ok: true, message: msg });
}
