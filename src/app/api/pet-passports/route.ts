export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { getSignedInUserServer } from "@/lib/auth/role";
import {
  assignNumberForPassport,
  isFoundingMemberNumber,
  syncAndGetPassportRegistry,
} from "@/lib/passport/registry";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type PetPassportRow = {
  id: string;
  user_id: string;
  pet_name: string;
  pet_type: "cat" | "dog" | "bird" | "other";
  breed: string | null;
  gender: "male" | "female" | "unknown";
  birthday: string | null;
  adoption_date?: string | null;
  id_tag_number: string | null;
  features: string;
  next_vaccine_date: string | null;
  next_deworm_date: string | null;
  medical_note: string | null;
  image_url: string | null;
  passport_number?: number | null;
  is_founding_member?: boolean;
  created_at: string;
  updated_at: string;
};

const ADOPTION_TAG_RE = /\[領養紀念日:(\d{4}-\d{2}-\d{2})\]\s*/;

function unpackPassportRow(row: Record<string, unknown>): PetPassportRow {
  const rawNote = typeof row.medical_note === "string" ? row.medical_note : "";
  const match = rawNote.match(ADOPTION_TAG_RE);
  const adoption_date = match?.[1] ?? null;
  const cleanNote = rawNote.replace(ADOPTION_TAG_RE, "").trim() || null;
  return {
    ...(row as unknown as PetPassportRow),
    adoption_date,
    medical_note: cleanNote,
  };
}

function packMedicalNote(noteRaw: unknown, adoptionDateRaw: unknown): string | null {
  const cleanNote = String(noteRaw ?? "").replace(ADOPTION_TAG_RE, "").trim();
  const adoptionDate = sanitizeDate(adoptionDateRaw);
  const parts = [
    adoptionDate ? `[領養紀念日:${adoptionDate}]` : "",
    cleanNote,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join("\n") : null;
}

function sanitizeDate(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  return null;
}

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
  const user = await getSignedInUserServer();
  if (!user) return NextResponse.json({ error: "請先登入查看你的毛孩護照。" }, { status: 401 });

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("pet_passports")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    if (error.message.includes("pet_passports") || error.code === "42P01") {
      return NextResponse.json({ ok: true, migrationPending: true, items: [] });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  let byPassportId: Record<string, number> = {};
  try {
    const reg = await syncAndGetPassportRegistry();
    byPassportId = reg.byPassportId;
  } catch (regErr) {
    console.error("[pet-passports GET] registry sync failed:", regErr);
  }

  return NextResponse.json({
    ok: true,
    migrationPending: false,
    items: (data ?? []).map((r) => {
      const unpacked = unpackPassportRow(r as Record<string, unknown>);
      const num = byPassportId[unpacked.id] ?? null;
      return {
        ...unpacked,
        passport_number: num,
        is_founding_member: isFoundingMemberNumber(num),
      };
    }),
  });
}

export async function POST(req: NextRequest) {
  const user = await getSignedInUserServer();
  if (!user) return NextResponse.json({ error: "請先登入" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "無效請求" }, { status: 400 });

  const pet_name = String(body.pet_name ?? "").trim();
  if (!pet_name) return NextResponse.json({ error: "請填寫毛孩名字" }, { status: 400 });

  const petTypeRaw = String(body.pet_type ?? "cat").trim();
  const pet_type = ["cat", "dog", "bird", "other"].includes(petTypeRaw)
    ? (petTypeRaw as PetPassportRow["pet_type"])
    : "cat";
  const genderRaw = String(body.gender ?? "unknown").trim();
  const gender = ["male", "female", "unknown"].includes(genderRaw)
    ? (genderRaw as PetPassportRow["gender"])
    : "unknown";

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("pet_passports")
    .insert({
      user_id: user.id,
      pet_name,
      pet_type,
      breed: String(body.breed ?? "").trim() || null,
      gender,
      birthday: sanitizeDate(body.birthday),
      id_tag_number: String(body.id_tag_number ?? "").trim() || null,
      features: String(body.features ?? "").trim(),
      next_vaccine_date: sanitizeDate(body.next_vaccine_date),
      next_deworm_date: sanitizeDate(body.next_deworm_date),
      medical_note: packMedicalNote(body.medical_note, body.adoption_date),
      image_url: sanitizeHttpUrl(body.image_url),
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const unpacked = unpackPassportRow(data as Record<string, unknown>);
  let passportNumber: number | null = null;
  try {
    passportNumber = await assignNumberForPassport(unpacked.id);
  } catch (regErr) {
    console.error("[pet-passports] assignNumber failed:", regErr);
  }
  return NextResponse.json({
    ok: true,
    item: {
      ...unpacked,
      passport_number: passportNumber,
      is_founding_member: isFoundingMemberNumber(passportNumber),
    },
  });
}

export async function PATCH(req: NextRequest) {
  const user = await getSignedInUserServer();
  if (!user) return NextResponse.json({ error: "請先登入" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const id = String(body?.id ?? "").trim();
  if (!id) return NextResponse.json({ error: "缺少護照 ID" }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: existing } = await admin
    .from("pet_passports")
    .select("id, user_id")
    .eq("id", id)
    .maybeSingle();

  if (!existing || existing.user_id !== user.id) {
    return NextResponse.json({ error: "找不到該毛孩護照或沒有權限" }, { status: 404 });
  }

  const pet_name = String(body?.pet_name ?? "").trim();
  if (!pet_name) return NextResponse.json({ error: "請填寫毛孩名字" }, { status: 400 });

  const petTypeRaw = String(body?.pet_type ?? "cat").trim();
  const pet_type = ["cat", "dog", "bird", "other"].includes(petTypeRaw)
    ? (petTypeRaw as PetPassportRow["pet_type"])
    : "cat";
  const genderRaw = String(body?.gender ?? "unknown").trim();
  const gender = ["male", "female", "unknown"].includes(genderRaw)
    ? (genderRaw as PetPassportRow["gender"])
    : "unknown";

  const { data, error } = await admin
    .from("pet_passports")
    .update({
      pet_name,
      pet_type,
      breed: String(body?.breed ?? "").trim() || null,
      gender,
      birthday: sanitizeDate(body?.birthday),
      id_tag_number: String(body?.id_tag_number ?? "").trim() || null,
      features: String(body?.features ?? "").trim(),
      next_vaccine_date: sanitizeDate(body?.next_vaccine_date),
      next_deworm_date: sanitizeDate(body?.next_deworm_date),
      medical_note: packMedicalNote(body?.medical_note, body?.adoption_date),
      image_url: sanitizeHttpUrl(body?.image_url),
    })
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const unpacked = unpackPassportRow(data as Record<string, unknown>);
  let passportNumber: number | null = null;
  try {
    passportNumber = await assignNumberForPassport(unpacked.id);
  } catch (regErr) {
    console.error("[pet-passports] assignNumber failed:", regErr);
  }
  return NextResponse.json({
    ok: true,
    item: {
      ...unpacked,
      passport_number: passportNumber,
      is_founding_member: isFoundingMemberNumber(passportNumber),
    },
  });
}

export async function DELETE(req: NextRequest) {
  const user = await getSignedInUserServer();
  if (!user) return NextResponse.json({ error: "請先登入" }, { status: 401 });

  const id = String(new URL(req.url).searchParams.get("id") || "").trim();
  if (!id) return NextResponse.json({ error: "缺少護照 ID" }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: existing } = await admin
    .from("pet_passports")
    .select("id, user_id")
    .eq("id", id)
    .maybeSingle();

  if (!existing || existing.user_id !== user.id) {
    return NextResponse.json({ error: "找不到該毛孩護照或沒有權限" }, { status: 404 });
  }

  const { error } = await admin.from("pet_passports").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
