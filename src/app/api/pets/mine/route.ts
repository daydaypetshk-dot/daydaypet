export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";

import { REJECTED_PETS_SETTING_KEY, type RejectedPetRecord } from "@/app/api/admin/reject-pet/route";
import { getSignedInUserServer } from "@/lib/auth/role";
import { syncPetPhotoEmbeddings } from "@/lib/pets/image-embedding";
import { validateHkPhone } from "@/lib/pets/phone-validation";
import { supabaseAdmin } from "@/lib/supabase/admin";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function resolveRequestUser(req: NextRequest) {
  const cookieUser = await getSignedInUserServer();
  if (cookieUser) return cookieUser;
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return null;
  try {
    const admin = supabaseAdmin();
    const { data } = await admin.auth.getUser(token);
    return data?.user ?? null;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const user = await resolveRequestUser(req);
  if (!user) {
    return NextResponse.json({ error: "請先登入查看你嘅報料" }, { status: 401 });
  }

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("pets")
    .select(
      "id,pet_name,pet_type,breed,case_type,status,district,location,manual_address,lost_time,features,phone,enable_privacy,image_url,source_type,created_at",
    )
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Also include rejected user submissions so they never silently disappear
  const { data: rejSetting } = await admin
    .from("system_settings")
    .select("value")
    .eq("key", REJECTED_PETS_SETTING_KEY)
    .maybeSingle();
  const allRejected = Array.isArray(rejSetting?.value) ? (rejSetting.value as RejectedPetRecord[]) : [];
  const myRejected = allRejected
    .filter((r) => r.user_id === user.id || (user.email && r.user_email?.toLowerCase() === user.email.toLowerCase()))
    .map((r) => ({
      id: r.id,
      pet_name: r.pet_name,
      pet_type: r.pet_type,
      breed: r.breed,
      case_type: r.case_type,
      status: "rejected" as const,
      district: r.district,
      location: r.location,
      manual_address: r.manual_address,
      lost_time: r.lost_time,
      features: r.features,
      phone: r.phone,
      image_url: r.image_url,
      created_at: r.created_at,
      rejection_reason: r.rejection_reason,
      rejected_at: r.rejected_at,
    }));

  const combined = [...(data ?? []), ...myRejected].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );

  return NextResponse.json({ items: combined });
}

export async function PATCH(req: NextRequest) {
  const user = await resolveRequestUser(req);
  if (!user) {
    return NextResponse.json({ error: "登入狀態已過期，請重新登入後再儲存。" }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as {
    id?: string;
    action?: "resolve" | "update";
    pet_name?: string;
    breed?: string | null;
    district?: string | null;
    location?: string;
    manual_address?: string | null;
    features?: string;
    phone?: string;
    enable_privacy?: boolean;
    image_url?: string;
  } | null;

  const petId = String(body?.id ?? "").trim();
  if (!UUID_RE.test(petId)) {
    return NextResponse.json({ error: "無效的個案編號" }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const { data: existing, error: lookupErr } = await admin
    .from("pets")
    .select("id,user_id,status,case_type,source_type")
    .eq("id", petId)
    .maybeSingle();

  if (lookupErr) return NextResponse.json({ error: lookupErr.message }, { status: 500 });
  if (!existing || String(existing.user_id || "") !== user.id) {
    return NextResponse.json({ error: "找不到此案件或你未有編輯權限（請確認已登入認領時使用的帳戶）。" }, { status: 403 });
  }

  const updatePayload: Record<string, unknown> = {};
  if (body?.action === "resolve") {
    updatePayload.status = "resolved";
  } else {
    if (typeof body?.pet_name === "string" && body.pet_name.trim()) {
      updatePayload.pet_name = body.pet_name.trim();
    }
    if (typeof body?.breed === "string") {
      updatePayload.breed = body.breed.trim() || null;
    }
    if (typeof body?.district === "string") {
      updatePayload.district = body.district.trim() || null;
    }
    if (typeof body?.location === "string" && body.location.trim()) {
      updatePayload.location = body.location.trim();
    }
    if (typeof body?.manual_address === "string") {
      updatePayload.manual_address = body.manual_address.trim() || null;
    }
    if (typeof body?.features === "string") {
      updatePayload.features = body.features.trim();
    }
    if (typeof body?.phone === "string") {
      const cleanPhone = body.phone.trim();
      if (cleanPhone) {
        const phoneCheck = validateHkPhone(cleanPhone);
        if (!phoneCheck.ok) {
          return NextResponse.json({ error: phoneCheck.error }, { status: 400 });
        }
      }
      updatePayload.phone = cleanPhone;
    }
    if (typeof body?.enable_privacy === "boolean") {
      updatePayload.enable_privacy = body.enable_privacy;
      // If this was an auto-ingested/repost case later claimed by the owner, upgrade source_type so owner's privacy choice takes effect
      if (/^repost_/i.test(String(existing.source_type || ""))) {
        updatePayload.source_type =
          existing.case_type === "found_rescued"
            ? "rescuer"
            : existing.case_type === "spotted_unrescued"
              ? "witness"
              : "owner";
      }
    }
    if (typeof body?.image_url === "string" && body.image_url.trim()) {
      updatePayload.image_url = body.image_url.trim();
    }
  }

  if (Object.keys(updatePayload).length === 0) {
    return NextResponse.json({ error: "沒有需要更新的欄位" }, { status: 400 });
  }

  const { data: updated, error: updateErr } = await admin
    .from("pets")
    .update(updatePayload)
    .eq("id", petId)
    .eq("user_id", user.id)
    .select(
      "id,pet_name,pet_type,breed,case_type,status,district,location,manual_address,lost_time,features,phone,enable_privacy,image_url,source_type,created_at",
    )
    .maybeSingle();

  if (updateErr) {
    return NextResponse.json({ error: `儲存失敗：${updateErr.message}` }, { status: 400 });
  }
  if (!updated) {
    return NextResponse.json({ error: "儲存失敗：未能寫入個案資料，請重新整理後再試。" }, { status: 500 });
  }

  if (updated.id && typeof updatePayload.image_url === "string" && updatePayload.image_url) {
    await syncPetPhotoEmbeddings(updated.id, [updatePayload.image_url]).catch(() => {});
  }

  return NextResponse.json({ ok: true, item: updated });
}
