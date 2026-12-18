export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { getSignedInUserServer } from "@/lib/auth/role";
import { getCanonicalSiteUrl } from "@/lib/email/resend";
import { loadPmConversations, loadPmReports, savePmReports, type PmReport } from "@/lib/pm/store";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sendAdminWhatsAppAlert } from "@/lib/whatsapp/client";

async function resolveUser(req: NextRequest) {
  const cookieUser = await getSignedInUserServer();
  if (cookieUser) return cookieUser;
  const auth = req.headers.get("authorization") || "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  const { data } = await supabaseAdmin().auth.getUser(token).catch(() => ({ data: { user: null } }));
  return data?.user ?? null;
}

export async function POST(req: NextRequest) {
  const user = await resolveUser(req);
  if (!user) return NextResponse.json({ error: "請先登入" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as {
    conversation_id?: string;
    message_id?: string;
    reason?: string;
  } | null;

  const conversationId = String(body?.conversation_id || "").trim();
  const reason = String(body?.reason || "").trim();
  if (!conversationId || !reason) {
    return NextResponse.json({ error: "請填寫舉報原因" }, { status: 400 });
  }

  const allConvs = await loadPmConversations();
  const conv = allConvs.find((c) => c.id === conversationId);
  if (!conv || (conv.owner_user_id !== user.id && conv.initiator_user_id !== user.id)) {
    return NextResponse.json({ error: "找不到此對話或無權限舉報" }, { status: 403 });
  }

  const reportedUserId = conv.owner_user_id === user.id ? conv.initiator_user_id : conv.owner_user_id;
  const report: PmReport = {
    id: crypto.randomUUID(),
    conversation_id: conv.id,
    message_id: body?.message_id ? String(body.message_id) : null,
    reporter_user_id: user.id,
    reporter_email: user.email || null,
    reported_user_id: reportedUserId,
    reason: reason.slice(0, 500),
    status: "open",
    created_at: new Date().toISOString(),
  };

  const reports = await loadPmReports();
  await savePmReports([report, ...reports].slice(0, 500));

  const siteUrl = getCanonicalSiteUrl(req.headers.get("origin") || undefined);
  void sendAdminWhatsAppAlert(
    `【日日寵站內訊息舉報】\n來源：${conv.source_title}\n舉報原因：${reason.slice(0, 80)}\n🛠️ 後台處理：${siteUrl}/admin/dashboard?tab=pm-reports`,
  ).catch(() => {});

  return NextResponse.json({ ok: true, report });
}
