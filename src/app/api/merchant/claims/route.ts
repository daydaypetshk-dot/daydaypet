export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";

import { getSignedInUserServer } from "@/lib/auth/role";
import { getCanonicalSiteUrl, sendDayDayPetEmail } from "@/lib/email/resend";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sendAdminWhatsAppAlert } from "@/lib/whatsapp/client";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function resolveOrCreateUserIdByEmail(
  admin: ReturnType<typeof supabaseAdmin>,
  email: string,
  name: string,
  phone: string,
): Promise<string | null> {
  const normalized = email.trim().toLowerCase();
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: normalized,
    email_confirm: true,
    user_metadata: {
      full_name: name,
      phone,
      source: "merchant_claim_guest",
    },
  });
  if (!createErr && created?.user?.id) {
    return created.user.id;
  }

  // Email already exists in auth.users — look up existing user ID
  for (let page = 1; page <= 5; page++) {
    const { data: listData, error: listErr } = await admin.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (listErr || !listData?.users?.length) break;
    const found = listData.users.find((u) => (u.email || "").trim().toLowerCase() === normalized);
    if (found?.id) return found.id;
    if (listData.users.length < 200) break;
  }
  return null;
}

export async function GET() {
  const user = await getSignedInUserServer();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("merchant_claim_requests")
    .select(
      "id,place_id,applicant_name,applicant_phone,applicant_email,business_proof_note,status,admin_note,created_at,reviewed_at,guide_places(id,name,district,address,business_status)",
    )
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    if (error.message.includes("merchant_claim_requests")) {
      return NextResponse.json({ items: [], migrationPending: true });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ items: data ?? [] });
}

export async function POST(req: NextRequest) {
  const signedInUser = await getSignedInUserServer().catch(() => null);

  const body = (await req.json().catch(() => null)) as {
    placeId?: string;
    place_id?: string;
    applicantName?: string;
    applicant_name?: string;
    applicantPhone?: string;
    applicant_phone?: string;
    applicantEmail?: string;
    applicant_email?: string;
    businessProofNote?: string;
    business_proof_note?: string;
    proofType?: string;
    proofPath?: string;
    claimType?: "claim" | "dispute";
  } | null;

  const placeId = String(body?.placeId ?? body?.place_id ?? "").trim();
  const applicantName = String(body?.applicantName ?? body?.applicant_name ?? "").trim();
  const applicantPhone = String(body?.applicantPhone ?? body?.applicant_phone ?? "").trim();
  const applicantEmail = String(body?.applicantEmail ?? body?.applicant_email ?? signedInUser?.email ?? "").trim().toLowerCase();
  const rawNote = String(body?.businessProofNote ?? body?.business_proof_note ?? "").trim();
  const proofType = String(body?.proofType ?? "商業登記證／店面相").trim();
  const proofPath = String(body?.proofPath ?? "").trim();
  const isDispute = body?.claimType === "dispute";

  if (!UUID_RE.test(placeId)) {
    return NextResponse.json({ error: "無效的商戶／場地 ID。" }, { status: 400 });
  }
  if (!applicantName || !applicantPhone || !applicantEmail) {
    return NextResponse.json({ error: "請填寫聯絡人姓名、電話及電郵。" }, { status: 400 });
  }
  if (!EMAIL_RE.test(applicantEmail)) {
    return NextResponse.json({ error: "請填寫有效嘅電郵地址（用於日後綁定商戶中心）。" }, { status: 400 });
  }
  if (!/^claims\/[0-9a-f-]+\.(jpg|jpeg|png|webp|heic|heif)$/i.test(proofPath)) {
    return NextResponse.json(
      { error: "請先上載至少一張證明圖片（商業登記證副本、店面連招牌相片或商戶名片）。" },
      { status: 400 },
    );
  }

  const admin = supabaseAdmin();
  const { data: place, error: placeErr } = await admin
    .from("guide_places")
    .select("id,name,business_status,merchant_id")
    .eq("id", placeId)
    .maybeSingle();

  if (placeErr) return NextResponse.json({ error: placeErr.message }, { status: 500 });
  if (!place) return NextResponse.json({ error: "找不到該商戶／場地。" }, { status: 404 });
  if (!isDispute && place.business_status === "claimed" && place.merchant_id) {
    return NextResponse.json(
      { error: "此商戶已被認證認領。如你是真正負責人，請使用「申訴／奪回認領」提交證明。" },
      { status: 409 },
    );
  }

  const resolvedUserId =
    signedInUser?.id ?? (await resolveOrCreateUserIdByEmail(admin, applicantEmail, applicantName, applicantPhone));

  if (!resolvedUserId) {
    return NextResponse.json(
      { error: "系統暫時未能建立認領連結，請稍後再試或先登入商戶中心。" },
      { status: 500 },
    );
  }

  const { data: existingPending } = await admin
    .from("merchant_claim_requests")
    .select("id")
    .eq("place_id", placeId)
    .eq("user_id", resolvedUserId)
    .eq("status", "pending")
    .maybeSingle();

  if (existingPending?.id) {
    return NextResponse.json({ error: "此電郵／帳號已提交過該商戶的申請，正在等候管理員審批。" }, { status: 409 });
  }

  const structuredProofNote = [
    isDispute ? "[申訴奪回認領]" : "[商戶認領]",
    `[證明類型] ${proofType}`,
    `[證明檔案] ${proofPath}`,
    rawNote ? `[補充說明] ${rawNote}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const { data: inserted, error: insertErr } = await admin
    .from("merchant_claim_requests")
    .insert({
      place_id: placeId,
      user_id: resolvedUserId,
      applicant_name: applicantName,
      applicant_phone: applicantPhone,
      applicant_email: applicantEmail,
      business_proof_note: structuredProofNote,
      status: "pending",
    })
    .select("id,status")
    .single();

  if (insertErr) {
    return NextResponse.json({ error: insertErr.message }, { status: 400 });
  }

  const refPrefix = isDispute ? "DSP" : "CLM";
  const refCode = `${refPrefix}-${String(inserted.id || "").replace(/-/g, "").slice(0, 8).toUpperCase()}`;
  const siteBase = getCanonicalSiteUrl(req.headers.get("origin") || undefined);
  const adminReviewUrl = `${siteBase}/admin/dashboard?tab=merchant-claims&ref=${encodeURIComponent(inserted.id)}`;

  // Send confirmation email to merchant from 日日寵 DayDayPet
  await sendDayDayPetEmail({
    to: applicantEmail,
    from: "日日寵 DayDayPet <info@daydaypethk.com>",
    replyTo: "info@daydaypethk.com",
    subject: `日日寵 DayDayPet — 已收到你嘅商戶認領申請（編號：${refCode}）`,
    heading: `已收到「${place.name}」嘅認領申請`,
    bodyLines: [
      `多謝你提交商戶認領申請！`,
      `申請編號：${refCode}`,
      `商戶名稱：${place.name}`,
      `聯絡人：${applicantName}（${applicantPhone}）`,
      "管理員一般會於 1–2 個工作天內核實證明文件並透過電郵或 WhatsApp 通知你結果。批核後，直接用此電郵登入「日日寵商戶中心」即可自助管理店舖資料、上架產品、發佈優惠券及回覆評論。",
    ],
    ctaLabel: "前往日日寵商戶中心",
    ctaUrl: `${siteBase}/merchant`,
  }).catch(() => {});

  void sendAdminWhatsAppAlert(
    `【日日寵${isDispute ? "🚨 申訴奪回認領" : "商戶認領"}】${place.name}\n申請編號：${refCode}\n證明類型：${proofType}\n聯絡人：${applicantName}（${applicantPhone}）\n電郵：${applicantEmail}\n🛠️ 直達審批頁：${adminReviewUrl}`,
  ).catch(() => {});

  return NextResponse.json({ ok: true, claim: inserted, refCode });
}

export async function PATCH(req: NextRequest) {
  const user = await getSignedInUserServer();
  if (!user) return NextResponse.json({ error: "請先登入商戶帳號再提交申訴。" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as {
    claimId?: string;
    appealNote?: string;
    proofPath?: string;
  } | null;

  const claimId = String(body?.claimId ?? "").trim();
  const appealNote = String(body?.appealNote ?? "").trim();
  const proofPath = String(body?.proofPath ?? "").trim();

  if (!UUID_RE.test(claimId)) {
    return NextResponse.json({ error: "無效的認領申請編號。" }, { status: 400 });
  }
  if (!appealNote || appealNote.length < 3) {
    return NextResponse.json({ error: "請填寫補充說明或申訴資料（至少 3 個字）。" }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const { data: existing } = await admin
    .from("merchant_claim_requests")
    .select("id,user_id,applicant_email,place_id,status,business_proof_note,guide_places(name)")
    .eq("id", claimId)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "找不到此認領申請紀錄。" }, { status: 404 });
  }

  const userEmail = String(user.email || "").trim().toLowerCase();
  const isOwner =
    existing.user_id === user.id ||
    (userEmail && String(existing.applicant_email || "").trim().toLowerCase() === userEmail);
  if (!isOwner) {
    return NextResponse.json({ error: "你沒有權限對此認領申請提出申訴。" }, { status: 403 });
  }
  if (existing.status !== "rejected") {
    return NextResponse.json({ error: "只有被拒絕的申請先可以提交補資料申訴。" }, { status: 400 });
  }

  const nowHk = new Intl.DateTimeFormat("zh-HK", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date());

  const prevNote = String(existing.business_proof_note || "").trim();
  const proofLine =
    proofPath && /^claims\/[0-9a-f-]+\.(jpg|jpeg|png|webp|heic|heif)$/i.test(proofPath)
      ? `\n補充證明檔案：${proofPath}`
      : "";
  const updatedProofNote = `${prevNote}\n\n【申訴補資料 ${nowHk}】\n${appealNote}${proofLine}`.trim();

  const { error: updErr } = await admin
    .from("merchant_claim_requests")
    .update({
      status: "pending",
      business_proof_note: updatedProofNote,
      admin_note: `【申請人已提交申訴補件 ${nowHk}，待重新審核】`,
      reviewed_at: null,
    })
    .eq("id", claimId);

  if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });

  const relatedPlace = Array.isArray(existing.guide_places) ? existing.guide_places[0] : existing.guide_places;
  const placeName = String((relatedPlace as { name?: string } | null)?.name ?? "商戶");
  const siteUrl = getCanonicalSiteUrl(req.headers.get("origin") || undefined);

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (botToken && chatId) {
    const tgText = [
      `🔄 【商戶認領申訴補件】`,
      `商戶：${placeName}`,
      `申請人電郵：${existing.applicant_email}`,
      `補充說明：${appealNote}`,
      `直達審批：${siteUrl}/admin/dashboard?tab=merchants`,
    ].join("\n");
    void fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: tgText }),
    }).catch(() => {});
  }

  return NextResponse.json({ ok: true });
}
