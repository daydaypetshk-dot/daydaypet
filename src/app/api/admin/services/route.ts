export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import { isValidPetServiceCategory } from "@/lib/services/constants";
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

function normalizeStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => String(item ?? "").trim())
      .filter(Boolean)
      .slice(0, 12);
  }
  if (typeof value === "string") {
    return value
      .split(/[,，、\n]/)
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 12);
  }
  return [];
}

export async function GET() {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("pet_services")
    .select("*")
    .order("is_featured", { ascending: false })
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false })
    .limit(300);

  if (error) {
    if (error.message.includes("pet_services") || error.code === "42P01") {
      return NextResponse.json({ ok: true, migrationPending: true, items: [] });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const items = (data ?? []).map((row) => {
    const hl = Array.isArray(row.highlights) ? (row.highlights as string[]) : [];
    const isCourse =
      row.category === "other" &&
      hl.some((h) => String(h).includes("寵物相關課程") || String(h).includes("寵物課程"));
    if (isCourse) return { ...row, category: "courses" };
    const isPetComm =
      row.category === "other" && hl.some((h) => String(h).trim() === "寵物傳心");
    if (isPetComm) return { ...row, category: "pet-communication" };
    const isOnlineShop =
      row.category === "other" && hl.some((h) => String(h).trim() === "網上寵物店");
    if (isOnlineShop) return { ...row, category: "online-shop" };
    return row;
  });

  return NextResponse.json({ ok: true, migrationPending: false, items });
}

export async function POST(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });

  const name = String(body.name ?? "").trim();
  if (!name) return NextResponse.json({ error: "請填寫服務商或服務名稱" }, { status: 400 });

  const rawCategory = isValidPetServiceCategory(body.category) ? body.category : "other";
  const dbCategory =
    rawCategory === "courses" || rawCategory === "pet-communication" || rawCategory === "online-shop"
      ? "other"
      : rawCategory;
  const service_areas = normalizeStringArray(body.service_areas);
  const highlights = normalizeStringArray(body.highlights);
  if (rawCategory === "courses" && !highlights.includes("寵物相關課程")) {
    highlights.unshift("寵物相關課程");
  }
  if (rawCategory === "pet-communication" && !highlights.includes("寵物傳心")) {
    highlights.unshift("寵物傳心");
  }
  if (rawCategory === "online-shop" && !highlights.includes("網上寵物店")) {
    highlights.unshift("網上寵物店");
  }

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("pet_services")
    .insert({
      category: dbCategory,
      name,
      tagline: String(body.tagline ?? "").trim() || null,
      description: String(body.description ?? "").trim() || null,
      service_areas: service_areas.length > 0 ? service_areas : ["全港適用"],
      highlights,
      price_note: String(body.price_note ?? "").trim() || null,
      phone: String(body.phone ?? "").trim() || null,
      whatsapp: String(body.whatsapp ?? "").trim() || null,
      website_url: sanitizeHttpUrl(body.website_url),
      image_url: sanitizeHttpUrl(body.image_url),
      is_featured: Boolean(body.is_featured),
      is_active: body.is_active === undefined ? true : Boolean(body.is_active),
      sort_order: Number.isFinite(Number(body.sort_order)) ? Number(body.sort_order) : 100,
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
  const id = String(body?.id ?? "").trim();
  if (!id) return NextResponse.json({ error: "Missing service id" }, { status: 400 });

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  let isCoursesCategory = false;
  let isPetCommCategory = false;
  let isOnlineShopCategory = false;
  if (body?.category !== undefined && isValidPetServiceCategory(body.category)) {
    if (body.category === "courses") {
      updates.category = "other";
      isCoursesCategory = true;
    } else if (body.category === "pet-communication") {
      updates.category = "other";
      isPetCommCategory = true;
    } else if (body.category === "online-shop") {
      updates.category = "other";
      isOnlineShopCategory = true;
    } else {
      updates.category = body.category;
    }
  }
  if (body?.name !== undefined) {
    const name = String(body.name).trim();
    if (!name) return NextResponse.json({ error: "請填寫服務名稱" }, { status: 400 });
    updates.name = name;
  }
  if (body?.tagline !== undefined) updates.tagline = String(body.tagline ?? "").trim() || null;
  if (body?.description !== undefined) updates.description = String(body.description ?? "").trim() || null;
  if (body?.service_areas !== undefined) {
    const areas = normalizeStringArray(body.service_areas);
    updates.service_areas = areas.length > 0 ? areas : ["全港適用"];
  }
  if (body?.highlights !== undefined) {
    const hl = normalizeStringArray(body.highlights);
    if (isCoursesCategory && !hl.includes("寵物相關課程")) {
      hl.unshift("寵物相關課程");
    }
    if (isPetCommCategory && !hl.includes("寵物傳心")) {
      hl.unshift("寵物傳心");
    }
    if (isOnlineShopCategory && !hl.includes("網上寵物店")) {
      hl.unshift("網上寵物店");
    }
    updates.highlights = hl;
  }
  if (body?.price_note !== undefined) updates.price_note = String(body.price_note ?? "").trim() || null;
  if (body?.phone !== undefined) updates.phone = String(body.phone ?? "").trim() || null;
  if (body?.whatsapp !== undefined) updates.whatsapp = String(body.whatsapp ?? "").trim() || null;
  if (body?.website_url !== undefined) updates.website_url = sanitizeHttpUrl(body.website_url);
  if (body?.image_url !== undefined) updates.image_url = sanitizeHttpUrl(body.image_url);
  if (body?.is_featured !== undefined) updates.is_featured = Boolean(body.is_featured);
  if (body?.is_active !== undefined) updates.is_active = Boolean(body.is_active);
  if (body?.sort_order !== undefined && Number.isFinite(Number(body.sort_order))) {
    updates.sort_order = Number(body.sort_order);
  }

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("pet_services")
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, item: data });
}

export async function DELETE(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id")?.trim() || "";
  if (!id) return NextResponse.json({ error: "Missing service id" }, { status: 400 });

  const admin = supabaseAdmin();
  const { error } = await admin.from("pet_services").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
