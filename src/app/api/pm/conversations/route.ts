export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { getSignedInUserServer } from "@/lib/auth/role";
import {
  isBlockedBetween,
  loadPmBlocks,
  loadPmConversations,
  resolveSourceLiveStatus,
  savePmConversations,
  type PmConversation,
  type PmSourceType,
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

export async function GET(req: NextRequest) {
  const user = await resolveUser(req);
  if (!user) return NextResponse.json({ error: "請先登入查看站內訊息" }, { status: 401 });

  const [allConvs, blocks] = await Promise.all([loadPmConversations(), loadPmBlocks()]);
  const mine = allConvs
    .filter((c) => c.owner_user_id === user.id || c.initiator_user_id === user.id)
    .sort((a, b) => Date.parse(b.last_message_at) - Date.parse(a.last_message_at));

  const enriched = await Promise.all(
    mine.map(async (c) => {
      const isOwner = c.owner_user_id === user.id;
      const otherUserId = isOwner ? c.initiator_user_id : c.owner_user_id;
      const live = await resolveSourceLiveStatus(c.source_type, c.source_id);
      return {
        ...c,
        my_unread_count: isOwner ? c.owner_unread_count : c.initiator_unread_count,
        other_user_id: otherUserId,
        other_user_label: isOwner ? c.initiator_label : c.owner_label,
        is_blocked: isBlockedBetween(blocks, user.id, otherUserId),
        source_status: live.status,
        source_status_label: live.label,
      };
    }),
  );

  const totalUnread = enriched.reduce((sum, c) => sum + (c.my_unread_count || 0), 0);
  return NextResponse.json(
    { ok: true, conversations: enriched, totalUnread, viewerUserId: user.id },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(req: NextRequest) {
  const user = await resolveUser(req);
  if (!user) return NextResponse.json({ error: "請先登入會員，先可以傳送站內私訊。" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as {
    source_type?: PmSourceType;
    source_id?: string;
    source_title?: string;
    source_url?: string;
    owner_user_id?: string;
    owner_label?: string;
  } | null;

  const sourceType = body?.source_type;
  const sourceId = String(body?.source_id || "").trim();
  const sourceTitle = String(body?.source_title || "").trim().slice(0, 120);
  const sourceUrl = String(body?.source_url || "/").trim();
  const ownerUserId = String(body?.owner_user_id || "").trim();
  const ownerLabel = String(body?.owner_label || "發佈人").trim().slice(0, 60);

  if (!sourceType || !["secondhand", "adoption", "merchant_product", "sos"].includes(sourceType)) {
    return NextResponse.json({ error: "無效的來源類型" }, { status: 400 });
  }
  if (!sourceId || !ownerUserId) {
    return NextResponse.json({ error: "缺少對象或來源資料，無法開啟對話" }, { status: 400 });
  }
  if (ownerUserId === user.id) {
    return NextResponse.json({ error: "唔可以私訊自己。" }, { status: 400 });
  }

  const [allConvs, blocks] = await Promise.all([loadPmConversations(), loadPmBlocks()]);
  if (isBlockedBetween(blocks, user.id, ownerUserId)) {
    return NextResponse.json({ error: "雙方已封鎖，無法開啟新對話。" }, { status: 403 });
  }

  // Reuse existing conversation for the same source + pair
  const existing = allConvs.find(
    (c) =>
      c.source_type === sourceType &&
      c.source_id === sourceId &&
      ((c.owner_user_id === ownerUserId && c.initiator_user_id === user.id) ||
        (c.owner_user_id === user.id && c.initiator_user_id === ownerUserId)),
  );
  if (existing) {
    return NextResponse.json({ ok: true, conversation: existing, reused: true });
  }

  // Anti-scam rate limit for newly registered accounts (< 24 hours old): max 5 new conversations / hour
  const accountAgeMs = user.created_at ? Date.now() - Date.parse(user.created_at) : Number.MAX_SAFE_INTEGER;
  const isNewAccount = accountAgeMs < 24 * 60 * 60 * 1000;
  if (isNewAccount) {
    const oneHourAgo = Date.now() - 60 * 60 * 1000;
    const recentOpened = allConvs.filter(
      (c) => c.initiator_user_id === user.id && Date.parse(c.created_at) >= oneHourAgo,
    ).length;
    if (recentOpened >= 5) {
      return NextResponse.json(
        { error: "為防止詐騙濫發，新註冊帳戶每小時最多開啟 5 個新對話，請稍後再試。" },
        { status: 429 },
      );
    }
  }

  const initiatorLabel =
    String(
      (user.user_metadata as Record<string, unknown> | undefined)?.full_name ||
        (user.user_metadata as Record<string, unknown> | undefined)?.name ||
        user.email?.split("@")[0] ||
        "會員",
    ).trim() || "會員";

  const nowIso = new Date().toISOString();
  const conv: PmConversation = {
    id: crypto.randomUUID(),
    source_type: sourceType,
    source_id: sourceId,
    source_title: sourceTitle || "日日寵帖文",
    source_url: sourceUrl,
    owner_user_id: ownerUserId,
    owner_label: ownerLabel,
    initiator_user_id: user.id,
    initiator_label: initiatorLabel,
    last_message_at: nowIso,
    last_message_preview: "已開啟新對話",
    owner_unread_count: 0,
    initiator_unread_count: 0,
    created_at: nowIso,
  };

  await savePmConversations([conv, ...allConvs].slice(0, 1000));
  return NextResponse.json({ ok: true, conversation: conv, reused: false });
}
