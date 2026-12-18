export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { getCanonicalSiteUrl, resolveUserEmailById, sendDayDayPetEmail } from "@/lib/email/resend";
import { loadMerchantTransfers, saveMerchantTransfers, type MerchantTransferRecord } from "@/lib/merchant/transfers";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sendAdminWhatsAppAlert } from "@/lib/whatsapp/client";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "資料格式不正確" }, { status: 400 });

  const placeId = String(body.place_id ?? "").trim();
  const toName = String(body.to_name ?? "").trim();
  const toPhone = String(body.to_phone ?? "").trim();
  const toEmail = String(body.to_email ?? "").trim().toLowerCase();
  const proofNote = String(body.proof_note ?? "").trim();
  const proofPath = String(body.proof_path ?? "").trim() || null;

  if (!placeId) return NextResponse.json({ error: "請選擇需要轉手嘅商戶" }, { status: 400 });
  if (!toName || !toPhone || !EMAIL_RE.test(toEmail)) {
    return NextResponse.json({ error: "請填寫新負責人姓名、電話及有效電郵地址" }, { status: 400 });
  }
  if (!proofNote && !proofPath) {
    return NextResponse.json({ error: "請提供轉手／商業登記證明或補充說明" }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const { data: place, error: placeErr } = await admin
    .from("guide_places")
    .select("id, name, merchant_id, business_status, metadata")
    .eq("id", placeId)
    .maybeSingle();

  if (placeErr || !place) {
    return NextResponse.json({ error: "找不到該商戶地點" }, { status: 404 });
  }
  if (place.business_status !== "claimed" || !place.merchant_id) {
    return NextResponse.json({ error: "此商戶目前未被認領，請直接提交一般商戶認領申請。" }, { status: 400 });
  }

  const meta =
    place.metadata && typeof place.metadata === "object" && !Array.isArray(place.metadata)
      ? (place.metadata as Record<string, unknown>)
      : {};
  const fromEmail =
    (await resolveUserEmailById(place.merchant_id)) ||
    String(meta.merchant_contact_email || "").trim().toLowerCase();

  if (!fromEmail) {
    return NextResponse.json({ error: "無法取得原負責人電郵，請聯絡管理員協助處理。" }, { status: 400 });
  }

  const record: MerchantTransferRecord = {
    id: crypto.randomUUID(),
    place_id: place.id,
    place_name: place.name,
    from_user_id: place.merchant_id,
    from_email: fromEmail,
    to_name: toName,
    to_phone: toPhone,
    to_email: toEmail,
    proof_note: proofNote,
    proof_path: proofPath,
    status: "pending_admin",
    created_at: new Date().toISOString(),
  };

  const list = await loadMerchantTransfers();
  const saveErr = await saveMerchantTransfers([record, ...list].slice(0, 300));
  if (saveErr) return NextResponse.json({ error: saveErr.message }, { status: 500 });

  const siteUrl = getCanonicalSiteUrl(req.headers.get("origin") || undefined);
  const refCode = `TRF-${record.id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;

  await sendDayDayPetEmail({
    to: toEmail,
    subject: `【日日寵 DayDayPet】已收到「${place.name}」商戶轉手申請（${refCode}）`,
    heading: `已收到「${place.name}」商戶轉手申請`,
    bodyLines: [
      `多謝提交商戶轉手／更改負責人申請（編號：${refCode}）。`,
      "管理員會先核實你嘅證明文件，批核後會寄確認信俾原有負責人確認同意，原負責人確認後轉手先會正式生效。",
    ],
    ctaLabel: "前往日日寵商戶中心",
    ctaUrl: `${siteUrl}/merchant`,
  }).catch(() => {});

  void sendAdminWhatsAppAlert(
    `【日日寵商戶轉手申請】${refCode}\n商戶：${place.name}\n新負責人：${toName}（${toEmail} / ${toPhone}）\n原負責人：${fromEmail}\n🛠️ 直達審批：${siteUrl}/admin/dashboard?tab=merchants`,
  ).catch(() => {});

  return NextResponse.json({ ok: true, item: record, refCode });
}
