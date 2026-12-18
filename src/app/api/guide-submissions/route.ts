export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { getSignedInUserServer } from "@/lib/auth/role";
import { getCanonicalSiteUrl, sendDayDayPetEmail } from "@/lib/email/resend";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sendAdminWhatsAppAlert } from "@/lib/whatsapp/client";

const ALLOWED_TYPES = new Set(["correction", "new_place", "merchant_new_place"]);
const ALLOWED_ISSUES = new Set([
  "temporarily_closed",
  "closed_permanently",
  "wrong_hours",
  "wrong_address",
  "wrong_info",
  "add_photo",
  "other",
]);

function sanitizeHttpUrl(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  try {
    const u = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
    if (u.protocol === "http:" || u.protocol === "https:") return u.toString();
  } catch {
    return null;
  }
  return null;
}

function normalizeUuid(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw) ? raw : null;
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });

  const submission_type = String(body.submission_type ?? "").trim();
  if (!ALLOWED_TYPES.has(submission_type)) {
    return NextResponse.json({ error: "無效嘅提交類型" }, { status: 400 });
  }

  const place_name = String(body.place_name ?? "").trim();
  if (!place_name) {
    return NextResponse.json({ error: "請填寫地點或店舖名稱" }, { status: 400 });
  }

  const details = String(body.details ?? "").trim();
  if (!details || details.length < 4) {
    return NextResponse.json({ error: "請簡單填寫更正內容或地點介紹（至少 4 個字）" }, { status: 400 });
  }

  // Optional authenticated user
  let userId: string | null = null;
  try {
    const user = await getSignedInUserServer();
    userId = user?.id ?? null;
  } catch {
    userId = null;
  }

  const rawIssue = String(body.issue_type ?? "").trim();
  const issue_type =
    submission_type === "correction" && ALLOWED_ISSUES.has(rawIssue) ? rawIssue : null;
  const photo_url = sanitizeHttpUrl(body.photo_url);
  const fullDetails = photo_url ? `${details}\n\n[店面相片] ${photo_url}` : details;

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("guide_submissions")
    .insert({
      submission_type,
      status: "pending",
      user_id: userId,
      place_id: normalizeUuid(body.place_id),
      place_name: place_name.slice(0, 120),
      category_id: normalizeUuid(body.category_id),
      category_name: String(body.category_name ?? "").trim().slice(0, 60) || null,
      district: String(body.district ?? "").trim().slice(0, 40) || null,
      address: String(body.address ?? "").trim().slice(0, 240) || null,
      opening_hours: String(body.opening_hours ?? "").trim().slice(0, 160) || null,
      phone: String(body.phone ?? "").trim().slice(0, 60) || null,
      website_url: sanitizeHttpUrl(body.website_url),
      issue_type,
      details: fullDetails.slice(0, 2000),
      contact_name: String(body.contact_name ?? "").trim().slice(0, 80) || null,
      contact_phone: String(body.contact_phone ?? "").trim().slice(0, 60) || null,
      contact_email: String(body.contact_email ?? "").trim().slice(0, 120) || null,
    })
    .select("id, submission_type, status, place_name, created_at")
    .single();

  if (error) {
    if (error.message.includes("guide_submissions") || error.code === "42P01") {
      return NextResponse.json(
        { error: "系統尚未建立報料資料表（請管理員先執行 054_guide_submissions_and_corrections.sql）" },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const refCode = `DDP-${String(data.id || "").replace(/-/g, "").slice(0, 8).toUpperCase()}`;
  const siteBase = getCanonicalSiteUrl(req.headers.get("origin") || undefined);
  const adminReviewUrl =
    submission_type === "merchant_new_place"
      ? `${siteBase}/admin/dashboard?tab=merchants&subtab=new-stores&ref=${encodeURIComponent(data.id)}`
      : `${siteBase}/admin/dashboard?tab=submissions&ref=${encodeURIComponent(data.id)}`;
  const contactEmail = String(body.contact_email ?? "").trim().toLowerCase();

  // Send confirmation email to merchant/applicant from 日日寵 DayDayPet
  if (contactEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    await sendDayDayPetEmail({
      to: contactEmail,
      from: "日日寵 DayDayPet <info@daydaypethk.com>",
      replyTo: "info@daydaypethk.com",
      subject: `日日寵 DayDayPet — 已收到你嘅申請（編號：${refCode}）`,
      heading: `已收到「${place_name}」嘅申請`,
      bodyLines: [
        `多謝你向日日寵 DayDayPet 提交申請！`,
        `申請編號：${refCode}`,
        `商戶／地點名稱：${place_name}`,
        "管理員一般會於 1–2 個工作天內完成核實並透過電郵或 WhatsApp 通知你結果。批核後，你可以用同一個電郵登入「日日寵商戶中心」管理資料。",
      ],
      ctaLabel: "前往日日寵商戶中心",
      ctaUrl: `${siteBase}/merchant`,
    }).catch(() => {});
  }

  // Telegram admin notification with direct deep link to this submission
  const typeLabel =
    submission_type === "correction"
      ? "🛠️ 資料更正回報"
      : submission_type === "merchant_new_place"
        ? "🏪 商戶申請上架新店"
        : "📍 會員推薦新地點";
  void sendAdminWhatsAppAlert(
    `【日日寵新通知】${typeLabel}\n申請編號：${refCode}\n名稱：${place_name}\n內容：${details.slice(0, 80)}\n🛠️ 直達審批頁：${adminReviewUrl}`,
  ).catch(() => {});

  return NextResponse.json({ ok: true, item: data, refCode });
}
