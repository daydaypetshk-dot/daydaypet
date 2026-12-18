export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import { getCanonicalSiteUrl, sendDayDayPetEmail } from "@/lib/email/resend";
import { loadMerchantTransfers, saveMerchantTransfers } from "@/lib/merchant/transfers";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function GET() {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const list = await loadMerchantTransfers();
  const admin = supabaseAdmin();
  const now = Date.now();
  let changed = false;

  const enriched = await Promise.all(
    list.map(async (item) => {
      let nextStatus = item.status;
      if (
        nextStatus === "pending_owner_confirm" &&
        item.confirm_expires_at &&
        Date.parse(item.confirm_expires_at) < now
      ) {
        nextStatus = "expired";
        changed = true;
      }
      let signedProofUrl: string | null = null;
      if (item.proof_path) {
        const { data } = await admin.storage
          .from("merchant-proofs")
          .createSignedUrl(item.proof_path, 600);
        signedProofUrl = data?.signedUrl ?? null;
      }
      return { ...item, status: nextStatus, signed_proof_url: signedProofUrl };
    }),
  );

  if (changed) {
    await saveMerchantTransfers(
      enriched.map(({ signed_proof_url: _s, ...rest }) => rest),
    );
  }

  return NextResponse.json({ ok: true, items: enriched });
}

export async function PATCH(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const body = (await req.json().catch(() => null)) as {
    id?: string;
    action?: "approve_send_confirm" | "reject";
    admin_note?: string;
  } | null;

  const id = String(body?.id || "").trim();
  const action = body?.action;
  if (!id || !action) return NextResponse.json({ error: "缺少必要參數" }, { status: 400 });

  const list = await loadMerchantTransfers();
  const idx = list.findIndex((r) => r.id === id);
  if (idx === -1) return NextResponse.json({ error: "找不到該轉手申請" }, { status: 404 });

  const target = list[idx];
  const siteUrl = getCanonicalSiteUrl(req.headers.get("origin") || undefined);

  if (action === "reject") {
    const reason = String(body?.admin_note || "").trim();
    if (!reason) return NextResponse.json({ error: "請填寫未通過原因" }, { status: 400 });
    const updated = {
      ...target,
      status: "rejected" as const,
      admin_note: reason,
      approved_by: guard.user.id,
      approved_by_email: guard.user.email || "",
      approved_at: new Date().toISOString(),
    };
    const nextList = list.map((r, i) => (i === idx ? updated : r));
    await saveMerchantTransfers(nextList);

    await sendDayDayPetEmail({
      to: target.to_email,
      subject: `【日日寵 DayDayPet】「${target.place_name}」商戶轉手申請未通過`,
      heading: `「${target.place_name}」商戶轉手申請未通過`,
      bodyLines: [
        `你好 ${target.to_name}，你提交嘅「${target.place_name}」商戶轉手申請暫時未能通過。`,
        `原因：${reason}`,
        "如有需要補交證明文件，歡迎重新提交或 WhatsApp 9359 7785 聯絡我們。",
      ],
      ctaLabel: "前往日日寵商戶中心",
      ctaUrl: `${siteUrl}/merchant`,
    }).catch(() => {});

    return NextResponse.json({ ok: true, item: updated });
  }

  if (action === "approve_send_confirm") {
    const token = crypto.randomBytes(24).toString("hex");
    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();
    const updated = {
      ...target,
      status: "pending_owner_confirm" as const,
      confirm_token: token,
      confirm_expires_at: expiresAt,
      approved_by: guard.user.id,
      approved_by_email: guard.user.email || "",
      approved_at: new Date().toISOString(),
      admin_note: String(body?.admin_note || "").trim() || "管理員已核實證明，等待原負責人確認同意",
    };
    const nextList = list.map((r, i) => (i === idx ? updated : r));
    await saveMerchantTransfers(nextList);

    const confirmUrl = `${siteUrl}/merchant/transfer/confirm?token=${encodeURIComponent(token)}`;

    await sendDayDayPetEmail({
      to: target.from_email,
      subject: `【日日寵 DayDayPet】請確認商戶轉手申請：「${target.place_name}」`,
      heading: `有人申請接管「${target.place_name}」商戶管理權`,
      bodyLines: [
        `你好，管理員已核實以下商戶轉手／更改負責人申請：`,
        `商戶名稱：${target.place_name}`,
        `新負責人：${target.to_name}（電郵：${target.to_email}／電話：${target.to_phone}）`,
        "為保障你嘅商戶安全，必須由你親自撳下方確認連結並同意，轉手先會正式完成（連結有效 72 小時）。如非本人同意，請唔好確認或立即 WhatsApp 9359 7785 聯絡我們。",
      ],
      ctaLabel: "前往確認或拒絕轉手",
      ctaUrl: confirmUrl,
    }).catch(() => {});

    return NextResponse.json({ ok: true, item: updated });
  }

  return NextResponse.json({ error: "不支援的操作" }, { status: 400 });
}
