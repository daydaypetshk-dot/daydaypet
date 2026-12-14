export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { getSignedInUserServer, getUserRoleServer } from "@/lib/auth/role";
import { getCanonicalSiteUrl, resolveUserEmailById, sendDayDayPetEmail } from "@/lib/email/resend";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type AdoptionApplicationRow = {
  id: string;
  adoption_id: string | null;
  agency_user_id: string | null;
  applicant_user_id: string | null;
  application_type: "adopt" | "foster";
  real_name: string;
  phone: string;
  email: string | null;
  address: string;
  housing_type: string | null;
  pet_experience: string;
  foster_duration: string | null;
  message: string | null;
  status: "pending" | "contacted" | "approved" | "rejected";
  agency_note: string | null;
  adopted_at: string | null;
  followup_date: string | null;
  followup_done: boolean;
  created_at: string;
  updated_at: string;
  pet_adoptions?: {
    id: string;
    pet_name: string;
    species: string;
    organization_name: string | null;
    image_url: string | null;
  } | null;
};

function sanitizeDate(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
}

export async function GET() {
  const user = await getSignedInUserServer();
  if (!user) {
    return NextResponse.json({ error: "請先登入領養機構後台" }, { status: 401 });
  }

  const role = await getUserRoleServer(user.id, user.email);
  const admin = supabaseAdmin();

  let query = admin
    .from("adoption_applications")
    .select("*, pet_adoptions(id,pet_name,species,organization_name,image_url)")
    .order("created_at", { ascending: false })
    .limit(150);

  if (role !== "admin") {
    query = query.eq("agency_user_id", user.id);
  }

  const { data, error } = await query;
  if (error) {
    if (error.message.includes("adoption_applications") || error.code === "42P01") {
      return NextResponse.json({ ok: true, migrationPending: true, items: [] });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    migrationPending: false,
    items: (data ?? []) as AdoptionApplicationRow[],
  });
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "無效的請求內容" }, { status: 400 });

  const adoption_id = String(body.adoption_id ?? "").trim() || null;
  const application_type = body.application_type === "foster" ? "foster" : "adopt";
  const real_name = String(body.real_name ?? "").trim();
  const phone = String(body.phone ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase() || null;
  const address = String(body.address ?? "").trim();
  const housing_type = String(body.housing_type ?? "").trim() || null;
  const pet_experience = String(body.pet_experience ?? "").trim();
  const foster_duration = String(body.foster_duration ?? "").trim() || null;
  const message = String(body.message ?? "").trim() || null;

  if (!real_name || real_name.length < 2) {
    return NextResponse.json({ error: "請填寫真實姓名（實名申請）" }, { status: 400 });
  }
  if (!phone || phone.replace(/\D/g, "").length < 8) {
    return NextResponse.json({ error: "請填寫有效的聯絡電話／WhatsApp 號碼" }, { status: 400 });
  }
  if (!address || address.length < 5) {
    return NextResponse.json({ error: "請填寫詳細居住地址（只供領養機構審核，永不公開）" }, { status: 400 });
  }
  if (!pet_experience || pet_experience.length < 4) {
    return NextResponse.json({ error: "請簡述你的養寵經驗（新手亦可如實填寫）" }, { status: 400 });
  }

  const user = await getSignedInUserServer().catch(() => null);
  const admin = supabaseAdmin();

  let agencyUserId: string | null = null;
  let petName = "待領養毛孩";
  if (adoption_id) {
    const { data: adoption } = await admin
      .from("pet_adoptions")
      .select("id,user_id,pet_name")
      .eq("id", adoption_id)
      .maybeSingle();
    if (adoption) {
      agencyUserId = adoption.user_id ?? null;
      petName = adoption.pet_name || petName;
    }
  }

  // Always defaults to 'pending' — platform NEVER auto-approves; agency retains full decision control
  const { data, error } = await admin
    .from("adoption_applications")
    .insert({
      adoption_id,
      agency_user_id: agencyUserId,
      applicant_user_id: user?.id ?? null,
      application_type,
      real_name,
      phone,
      email,
      address,
      housing_type,
      pet_experience,
      foster_duration,
      message,
      status: "pending",
    })
    .select("*")
    .single();

  if (error) {
    if (error.message.includes("adoption_applications") || error.code === "42P01") {
      return NextResponse.json(
        { error: "系統尚未啟用領養申請資料表（請先執行 055_adoption_agency_tools.sql）" },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Notify agency via Resend email if available
  const agencyEmail = await resolveUserEmailById(agencyUserId);
  if (agencyEmail) {
    const siteUrl = getCanonicalSiteUrl(req.headers.get("origin") || undefined);
    const kindLabel = application_type === "foster" ? "暫托配對申請" : "領養申請";
    void sendDayDayPetEmail({
      to: agencyEmail,
      subject: `❤️ 收到新${kindLabel}：「${petName}」（申請人：${real_name}）｜日日寵`,
      heading: `「${petName}」收到一份新${kindLabel}`,
      bodyLines: [
        `申請類型：${kindLabel}`,
        `申請人實名：${real_name}`,
        `聯絡電話：${phone}`,
        `居住地址：${address}`,
        `養寵經驗：${pet_experience}`,
        "批核權完全歸屬貴機構，請登入日日寵領養機構後台審核及安排聯絡。",
      ],
      ctaLabel: "🏛️ 前往領養機構後台審核",
      ctaUrl: `${siteUrl}/adopt/agency`,
    }).catch(() => {});
  }

  return NextResponse.json({ ok: true, item: data as AdoptionApplicationRow });
}

export async function PATCH(req: NextRequest) {
  const user = await getSignedInUserServer();
  if (!user) return NextResponse.json({ error: "請先登入" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const id = String(body?.id ?? "").trim();
  if (!id) return NextResponse.json({ error: "缺少申請 ID" }, { status: 400 });

  const role = await getUserRoleServer(user.id, user.email);
  const admin = supabaseAdmin();

  const { data: existing } = await admin
    .from("adoption_applications")
    .select("*, pet_adoptions(pet_name)")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "找不到該申請紀錄" }, { status: 404 });
  if (role !== "admin" && existing.agency_user_id !== user.id) {
    return NextResponse.json({ error: "只有該毛孩所屬領養機構或管理員可審批此申請" }, { status: 403 });
  }

  const updatePayload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (typeof body?.status === "string" && ["pending", "contacted", "approved", "rejected"].includes(body.status)) {
    updatePayload.status = body.status;
  }
  if (body?.agency_note !== undefined) {
    updatePayload.agency_note = String(body.agency_note ?? "").trim() || null;
  }
  if (body?.adopted_at !== undefined) {
    updatePayload.adopted_at = sanitizeDate(body.adopted_at);
  }
  if (body?.followup_date !== undefined) {
    updatePayload.followup_date = sanitizeDate(body.followup_date);
  }
  if (typeof body?.followup_done === "boolean") {
    updatePayload.followup_done = body.followup_done;
  }

  const { data, error } = await admin
    .from("adoption_applications")
    .update(updatePayload)
    .eq("id", id)
    .select("*, pet_adoptions(id,pet_name,species,organization_name,image_url)")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Email applicant on status transition if email provided
  if (
    existing.email &&
    updatePayload.status &&
    updatePayload.status !== existing.status &&
    (updatePayload.status === "approved" || updatePayload.status === "rejected")
  ) {
    const petName =
      (Array.isArray(existing.pet_adoptions)
        ? existing.pet_adoptions[0]?.pet_name
        : existing.pet_adoptions?.pet_name) || "毛孩";
    const siteUrl = getCanonicalSiteUrl(req.headers.get("origin") || undefined);
    const approved = updatePayload.status === "approved";
    void sendDayDayPetEmail({
      to: existing.email,
      subject: approved
        ? `🎉 你的領養／暫托申請已獲機構初步通過（「${petName}」）｜日日寵`
        : `領養／暫托申請進度更新（「${petName}」）｜日日寵`,
      heading: approved
        ? `機構已通過你對「${petName}」嘅申請！`
        : `「${petName}」領養／暫托申請進度更新`,
      bodyLines: approved
        ? [
            `你好 ${existing.real_name}，負責「${petName}」嘅領養機構／義工已經核實並批核你嘅申請，稍後會直接聯絡你安排接見或交收細節。`,
            ...(updatePayload.agency_note ? [`機構備註：${String(updatePayload.agency_note)}`] : []),
          ]
        : [
            `你好 ${existing.real_name}，多謝你對「${petName}」嘅關心。領養機構經綜合評估後，今次暫未能配對成功。`,
            ...(updatePayload.agency_note ? [`機構備註：${String(updatePayload.agency_note)}`] : []),
            "歡迎繼續喺日日寵領養牆瀏覽其他等待屋企嘅毛孩。",
          ],
      ctaLabel: "❤️ 返回日日寵領養牆",
      ctaUrl: `${siteUrl}/adopt`,
    }).catch(() => {});
  }

  return NextResponse.json({ ok: true, item: data as AdoptionApplicationRow });
}
