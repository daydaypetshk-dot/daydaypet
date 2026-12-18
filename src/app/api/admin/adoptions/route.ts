export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import { getCanonicalSiteUrl, resolveUserEmailById, sendDayDayPetEmail } from "@/lib/email/resend";
import { supabaseAdmin } from "@/lib/supabase/admin";

function sanitizeHttpUrl(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol === "http:" || u.protocol === "https:") return u.toString();
  } catch {
    return null;
  }
  return null;
}

export async function GET() {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("pet_adoptions")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    if (error.message.includes("pet_adoptions") || error.code === "42P01") {
      return NextResponse.json({ ok: true, migrationPending: true, items: [] });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, migrationPending: false, items: data ?? [] });
}

export async function POST(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });

  const pet_name = String(body.pet_name ?? "").trim();
  if (!pet_name) return NextResponse.json({ error: "請填寫毛孩名字" }, { status: 400 });

  const image_url = sanitizeHttpUrl(body.image_url);
  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("pet_adoptions")
    .insert({
      user_id: guard.user.id,
      source_type: body.source_type === "community" ? "community" : "organization",
      status: "approved",
      pet_name,
      species: ["cat", "dog", "rabbit", "bird", "other"].includes(String(body.species))
        ? String(body.species)
        : "cat",
      breed: String(body.breed ?? "").trim() || null,
      gender: ["male", "female", "unknown"].includes(String(body.gender))
        ? String(body.gender)
        : "unknown",
      age_text: String(body.age_text ?? "").trim() || null,
      district: String(body.district ?? "全港").trim() || "全港",
      neutered: Boolean(body.neutered),
      vaccinated: Boolean(body.vaccinated),
      microchipped: Boolean(body.microchipped),
      organization_name: String(body.organization_name ?? "").trim() || null,
      external_apply_url: sanitizeHttpUrl(body.external_apply_url),
      contact_info: String(body.contact_info ?? "").trim() || null,
      story: String(body.story ?? "").trim(),
      image_url,
      image_urls: image_url ? [image_url] : [],
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, item: data });
}

export async function PATCH(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;

  const id = String(body?.id || "").trim();
  const status = body?.status !== undefined ? String(body.status || "").trim() : undefined;
  const adminNote = body?.admin_note !== undefined ? String(body.admin_note).trim() : undefined;
  if (!id) return NextResponse.json({ error: "缺少領養帖編號" }, { status: 400 });
  if (status !== undefined && !["pending", "approved", "adopted", "rejected"].includes(status)) {
    return NextResponse.json({ error: "狀態無效" }, { status: 400 });
  }
  if (status === "rejected" && !adminNote) {
    return NextResponse.json({ error: "未通過／下架前必須填寫原因" }, { status: 400 });
  }

  const updates: Record<string, unknown> = {};
  if (status !== undefined) updates.status = status;
  if (adminNote !== undefined) updates.admin_note = adminNote || null;
  if (typeof body?.pet_name === "string" && body.pet_name.trim()) updates.pet_name = body.pet_name.trim();
  if (typeof body?.breed === "string") updates.breed = body.breed.trim() || null;
  if (typeof body?.age_text === "string") updates.age_text = body.age_text.trim() || null;
  if (typeof body?.district === "string" && body.district.trim()) updates.district = body.district.trim();
  if (typeof body?.organization_name === "string") updates.organization_name = body.organization_name.trim() || null;
  if (typeof body?.contact_info === "string") updates.contact_info = body.contact_info.trim() || null;
  if (typeof body?.story === "string" && body.story.trim()) updates.story = body.story.trim();
  if (body?.external_apply_url !== undefined) updates.external_apply_url = sanitizeHttpUrl(body.external_apply_url);
  if (body?.image_url !== undefined) {
    const img = sanitizeHttpUrl(body.image_url);
    updates.image_url = img;
    if (img) updates.image_urls = [img];
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "沒有需要更新的欄位" }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("pet_adoptions")
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let emailNotified = false;
  if (status === "rejected" && data?.user_id) {
    const recipient = await resolveUserEmailById(data.user_id);
    if (recipient) {
      const siteUrl = getCanonicalSiteUrl(req.nextUrl.origin);
      const emailRes = await sendDayDayPetEmail({
        to: recipient,
        subject: `【日日寵 DayDayPet】你嘅領養帖「${data.pet_name || "待領養毛孩"}」未能通過審批`,
        heading: `領養帖「${data.pet_name || "待領養毛孩"}」未通過審批`,
        bodyLines: [
          `你好，你喺日日寵提交嘅領養帖「${data.pet_name || "待領養毛孩"}」暫時未能上架。`,
          `原因：${adminNote}`,
          "你可以按照以上提示補充或修正資料後，重新提交審批。",
        ],
        ctaLabel: "前往寵物領養牆",
        ctaUrl: `${siteUrl}/adopt`,
      });
      emailNotified = emailRes.ok;
    }
  }

  return NextResponse.json({ ok: true, item: data, emailNotified });
}

export async function DELETE(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const url = new URL(req.url);
  const id = String(url.searchParams.get("id") || "").trim();
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const admin = supabaseAdmin();
  const { error } = await admin.from("pet_adoptions").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
