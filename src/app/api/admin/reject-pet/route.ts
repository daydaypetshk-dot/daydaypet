export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import { getCanonicalSiteUrl, resolveUserEmailById, sendDayDayPetEmail } from "@/lib/email/resend";
import { createNotificationDispatchLog } from "@/lib/notifications/dispatch-log";
import { createNotification } from "@/lib/notifications/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const REJECTED_PETS_SETTING_KEY = "rejected_user_pet_submissions";

export const REJECTION_PRESET_REASONS: Record<string, string> = {
  duplicate: "此個案在尋寵地圖已有",
  insufficient_info: "資料不足，請補充地點／相片／聯絡方法",
  blurry_photo: "相片唔清晰，請重新上載",
};

export type RejectedPetRecord = {
  id: string;
  user_id: string | null;
  user_email: string | null;
  pet_name: string;
  pet_type: string;
  breed: string | null;
  case_type: string;
  district: string | null;
  location: string;
  manual_address: string | null;
  lost_time: string;
  features: string;
  phone: string;
  image_url: string;
  reason_code: string;
  rejection_reason: string;
  rejected_at: string;
  rejected_by: string;
  created_at: string;
};

async function readRejectedList(admin: ReturnType<typeof supabaseAdmin>): Promise<RejectedPetRecord[]> {
  const { data } = await admin
    .from("system_settings")
    .select("value")
    .eq("key", REJECTED_PETS_SETTING_KEY)
    .maybeSingle();
  return Array.isArray(data?.value) ? (data.value as RejectedPetRecord[]) : [];
}

async function writeRejectedList(admin: ReturnType<typeof supabaseAdmin>, list: RejectedPetRecord[]) {
  const { data: existing } = await admin
    .from("system_settings")
    .select("key")
    .eq("key", REJECTED_PETS_SETTING_KEY)
    .maybeSingle();
  if (existing) {
    await admin
      .from("system_settings")
      .update({ value: list })
      .eq("key", REJECTED_PETS_SETTING_KEY);
  } else {
    await admin
      .from("system_settings")
      .insert({ key: REJECTED_PETS_SETTING_KEY, value: list });
  }
}

export async function GET() {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const admin = supabaseAdmin();
  const items = await readRejectedList(admin);
  return NextResponse.json({ ok: true, items });
}

export async function POST(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const body = (await req.json().catch(() => null)) as {
    id?: string;
    reasonCode?: string;
    customReason?: string;
  } | null;

  const petId = String(body?.id || "").trim();
  const reasonCode = String(body?.reasonCode || "").trim();
  const customReason = String(body?.customReason || "").trim();

  if (!petId) {
    return NextResponse.json({ error: "缺少案件 ID。" }, { status: 400 });
  }

  let rejectionReason = "";
  if (reasonCode === "custom") {
    if (!customReason) {
      return NextResponse.json({ error: "請填寫自訂未通過原因。" }, { status: 400 });
    }
    rejectionReason = customReason.slice(0, 300);
  } else if (REJECTION_PRESET_REASONS[reasonCode]) {
    rejectionReason = REJECTION_PRESET_REASONS[reasonCode];
  } else {
    return NextResponse.json({ error: "請選擇未通過原因。" }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const { data: pet, error: lookupErr } = await admin
    .from("pets")
    .select("*")
    .eq("id", petId)
    .maybeSingle();

  if (lookupErr) return NextResponse.json({ error: lookupErr.message }, { status: 500 });
  if (!pet) return NextResponse.json({ error: "找不到該報料案件。" }, { status: 404 });

  const ownerEmail = await resolveUserEmailById(pet.user_id);
  const record: RejectedPetRecord = {
    id: pet.id,
    user_id: pet.user_id ?? null,
    user_email: ownerEmail,
    pet_name: pet.pet_name || "未命名毛孩",
    pet_type: pet.pet_type || "other",
    breed: pet.breed ?? null,
    case_type: pet.case_type || "lost",
    district: pet.district ?? null,
    location: pet.location || "",
    manual_address: pet.manual_address ?? null,
    lost_time: pet.lost_time || "",
    features: pet.features || "",
    phone: pet.phone || "",
    image_url: pet.image_url || "",
    reason_code: reasonCode,
    rejection_reason: rejectionReason,
    rejected_at: new Date().toISOString(),
    rejected_by: guard.user.email || guard.user.id,
    created_at: pet.created_at || new Date().toISOString(),
  };

  // Save rejected record first, then remove from pending pets queue
  const prevList = await readRejectedList(admin);
  const nextList = [record, ...prevList.filter((r) => r.id !== record.id)].slice(0, 500);
  await writeRejectedList(admin, nextList);

  const { error: delErr } = await admin.from("pets").delete().eq("id", petId);
  if (delErr) {
    return NextResponse.json({ error: delErr.message }, { status: 500 });
  }

  // Auto-notify submitter by email (from 日日寵 DayDayPet) & in-app notification
  const siteUrl = getCanonicalSiteUrl(req.headers.get("origin") || undefined);
  const isDuplicate = reasonCode === "duplicate";
  const followUpLine = isDuplicate
    ? "呢隻毛孩嘅走失個案已經喺日日寵尋寵地圖上架，所以唔需要重複提交。你可以直接去尋寵地圖查看同轉發。"
    : "你可以按以上原因補充返資料或重新上載清晰相片後，再次透過日日寵提交報料，我哋會盡快審核。";

  if (ownerEmail) {
    const emailRes = await sendDayDayPetEmail({
      to: ownerEmail,
      from: "日日寵 DayDayPet <info@daydaypethk.com>",
      replyTo: "info@daydaypethk.com",
      subject: `日日寵 DayDayPet — 尋寵報料「${record.pet_name}」審核通知`,
      heading: `你嘅報料「${record.pet_name}」未能通過審核`,
      bodyLines: [
        `你好，管理員已審核你提交嘅尋寵報料「${record.pet_name}」，目前未能上架。`,
        `原因：${rejectionReason}`,
        followUpLine,
      ],
      ctaLabel: isDuplicate ? "前往日日寵尋寵地圖查看" : "返回日日寵重新補充提交",
      ctaUrl: siteUrl,
    });
    await createNotificationDispatchLog({
      petId: record.id,
      ownerUserId: record.user_id,
      channel: "email_reporter_rejected",
      status: emailRes.ok ? "sent" : "failed",
      metadata: {
        triggeredByAdminUserId: guard.user.id,
        receiverLabel: "報料市民電郵（未通過）",
        receiverContact: ownerEmail,
        reason: emailRes.ok ? rejectionReason : emailRes.reason,
      },
    }).catch(() => {});
  }

  if (record.user_id) {
    await createNotification({
      userId: record.user_id,
      petId: record.id,
      title: `尋寵報料「${record.pet_name}」未通過審核`,
      content: `原因：${rejectionReason}。${followUpLine}`,
    }).catch(() => {});
  }

  return NextResponse.json({ ok: true, record, emailed: Boolean(ownerEmail) });
}
