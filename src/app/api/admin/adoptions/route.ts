export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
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

  const body = (await req.json().catch(() => null)) as {
    id?: string;
    status?: string;
    admin_note?: string;
  } | null;

  const id = String(body?.id || "").trim();
  const status = String(body?.status || "").trim();
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });
  if (!["pending", "approved", "adopted", "rejected"].includes(status)) {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("pet_adoptions")
    .update({
      status,
      ...(body?.admin_note !== undefined ? { admin_note: String(body.admin_note).trim() || null } : {}),
    })
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, item: data });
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
