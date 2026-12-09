export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";

import { getSignedInUserServer } from "@/lib/auth/role";
import { supabaseAdmin } from "@/lib/supabase/admin";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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
  const user = await getSignedInUserServer();
  if (!user) return NextResponse.json({ error: "請先登入會員帳號再提交商戶認領申請。" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as {
    placeId?: string;
    applicantName?: string;
    applicantPhone?: string;
    applicantEmail?: string;
    businessProofNote?: string;
  } | null;

  const placeId = String(body?.placeId ?? "").trim();
  const applicantName = String(body?.applicantName ?? "").trim();
  const applicantPhone = String(body?.applicantPhone ?? "").trim();
  const applicantEmail = String(body?.applicantEmail ?? user.email ?? "").trim();
  const businessProofNote = String(body?.businessProofNote ?? "").trim();

  if (!UUID_RE.test(placeId)) {
    return NextResponse.json({ error: "無效的商戶／場地 ID。" }, { status: 400 });
  }
  if (!applicantName || !applicantPhone || !applicantEmail) {
    return NextResponse.json({ error: "請填寫聯絡人姓名、電話及電郵。" }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const { data: place, error: placeErr } = await admin
    .from("guide_places")
    .select("id,name,business_status,merchant_id")
    .eq("id", placeId)
    .maybeSingle();

  if (placeErr) return NextResponse.json({ error: placeErr.message }, { status: 500 });
  if (!place) return NextResponse.json({ error: "找不到該商戶／場地。" }, { status: 404 });
  if (place.business_status === "claimed" && place.merchant_id) {
    return NextResponse.json({ error: "此商戶已被認證認領，如有疑問請聯絡平台管理員。" }, { status: 409 });
  }

  const { data: existingPending } = await admin
    .from("merchant_claim_requests")
    .select("id")
    .eq("place_id", placeId)
    .eq("user_id", user.id)
    .eq("status", "pending")
    .maybeSingle();

  if (existingPending?.id) {
    return NextResponse.json({ error: "你已提交過此商戶的認領申請，正在等候管理員審批。" }, { status: 409 });
  }

  const { data: inserted, error: insertErr } = await admin
    .from("merchant_claim_requests")
    .insert({
      place_id: placeId,
      user_id: user.id,
      applicant_name: applicantName,
      applicant_phone: applicantPhone,
      applicant_email: applicantEmail,
      business_proof_note: businessProofNote,
      status: "pending",
    })
    .select("id,status")
    .single();

  if (insertErr) {
    return NextResponse.json({ error: insertErr.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, claim: inserted });
}
