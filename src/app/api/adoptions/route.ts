export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { getSignedInUserServer, getUserRoleServer } from "@/lib/auth/role";
import { canViewQaRecordsServer, isQaTestRecord } from "@/lib/qa-filter";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type AdoptionRow = {
  id: string;
  user_id: string | null;
  source_type: "organization" | "community";
  status: "pending" | "approved" | "adopted" | "rejected";
  pet_name: string;
  species: "cat" | "dog" | "rabbit" | "bird" | "other";
  breed: string | null;
  gender: "male" | "female" | "unknown";
  age_text: string | null;
  district: string;
  neutered: boolean;
  vaccinated: boolean;
  microchipped: boolean;
  organization_name: string | null;
  external_apply_url: string | null;
  contact_info: string | null;
  story: string;
  image_url: string | null;
  image_urls: string[];
  admin_note: string | null;
  created_at: string;
  updated_at: string;
};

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

async function resolveRequestUser(req: NextRequest) {
  const cookieUser = await getSignedInUserServer();
  if (cookieUser) return cookieUser;
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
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
  const url = new URL(req.url);
  const mine = url.searchParams.get("mine") === "1";
  const species = String(url.searchParams.get("species") || "").trim();
  const sourceType = String(url.searchParams.get("source_type") || "").trim();
  const statusFilter = String(url.searchParams.get("status") || "").trim();

  const user = await resolveRequestUser(req);

  const admin = supabaseAdmin();
  const singleId = String(url.searchParams.get("id") || "").trim();
  if (singleId) {
    const { data: row, error: singleErr } = await admin
      .from("pet_adoptions")
      .select("*")
      .eq("id", singleId)
      .maybeSingle();
    if (singleErr) return NextResponse.json({ error: singleErr.message }, { status: 500 });
    return NextResponse.json({
      ok: true,
      item: (row as AdoptionRow | null) ?? null,
      viewerUserId: user?.id ?? null,
    });
  }

  let query = admin
    .from("pet_adoptions")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(120);

  if (mine) {
    if (!user) {
      return NextResponse.json({ error: "請先登入查看你發佈的領養帖。" }, { status: 401 });
    }
    query = query.eq("user_id", user.id);
  } else {
    if (statusFilter === "adopted") {
      query = query.eq("status", "adopted");
    } else if (statusFilter === "all") {
      query = query.in("status", ["approved", "adopted"]);
    } else {
      query = query.eq("status", "approved");
    }
  }

  if (species && species !== "all") {
    query = query.eq("species", species);
  }
  if (sourceType && sourceType !== "all") {
    query = query.eq("source_type", sourceType);
  }

  const { data, error } = await query;
  if (error) {
    if (error.message.includes("pet_adoptions") || error.code === "42P01") {
      return NextResponse.json({
        ok: true,
        migrationPending: true,
        items: [],
        viewerUserId: user?.id ?? null,
      });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const showQa = mine ? true : await canViewQaRecordsServer(req);
  const allRows = (data ?? []) as AdoptionRow[];
  const visibleRows = showQa
    ? allRows
    : allRows.filter((r) => !isQaTestRecord(r.pet_name, r.organization_name, r.story));

  return NextResponse.json({
    ok: true,
    migrationPending: false,
    items: visibleRows,
    viewerUserId: user?.id ?? null,
  });
}

export async function POST(req: NextRequest) {
  const user = await getSignedInUserServer();
  if (!user) {
    return NextResponse.json({ error: "請先登入會員，再發佈領養資訊。" }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "無效的請求內容" }, { status: 400 });

  const pet_name = String(body.pet_name ?? "").trim();
  const speciesRaw = String(body.species ?? "cat").trim();
  const species = ["cat", "dog", "rabbit", "bird", "other"].includes(speciesRaw)
    ? (speciesRaw as AdoptionRow["species"])
    : "cat";
  const sourceRaw = String(body.source_type ?? "community").trim();
  const source_type = sourceRaw === "organization" ? "organization" : "community";
  const genderRaw = String(body.gender ?? "unknown").trim();
  const gender = ["male", "female", "unknown"].includes(genderRaw)
    ? (genderRaw as AdoptionRow["gender"])
    : "unknown";
  const breed = String(body.breed ?? "").trim() || null;
  const age_text = String(body.age_text ?? "").trim() || null;
  const district = String(body.district ?? "全港").trim() || "全港";
  const organization_name = String(body.organization_name ?? "").trim() || null;
  const external_apply_url = sanitizeHttpUrl(body.external_apply_url);
  const contact_info = String(body.contact_info ?? "").trim() || null;
  const story = String(body.story ?? "").trim();
  const image_url = sanitizeHttpUrl(body.image_url);
  const image_urls = Array.isArray(body.image_urls)
    ? body.image_urls.map((u) => sanitizeHttpUrl(u)).filter((u): u is string => Boolean(u))
    : image_url
      ? [image_url]
      : [];

  if (!pet_name) return NextResponse.json({ error: "請填寫毛孩名字" }, { status: 400 });
  if (!story || story.length < 5) {
    return NextResponse.json({ error: "請輸入至少 5 字的毛孩介紹或領養條件" }, { status: 400 });
  }
  if (!external_apply_url && !contact_info) {
    return NextResponse.json(
      { error: "請填寫「機構領養申請連結」或「聯絡方式（WhatsApp / IG / 電話）」至少一項" },
      { status: 400 },
    );
  }

  const role = await getUserRoleServer(user.id, user.email);
  const initialStatus: AdoptionRow["status"] = role === "admin" ? "approved" : "pending";

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("pet_adoptions")
    .insert({
      user_id: user.id,
      source_type,
      status: initialStatus,
      pet_name,
      species,
      breed,
      gender,
      age_text,
      district,
      neutered: Boolean(body.neutered),
      vaccinated: Boolean(body.vaccinated),
      microchipped: Boolean(body.microchipped),
      organization_name,
      external_apply_url,
      contact_info,
      story,
      image_url: image_urls[0] ?? image_url,
      image_urls,
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    ok: true,
    item: data as AdoptionRow,
    autoApproved: initialStatus === "approved",
  });
}

export async function PATCH(req: NextRequest) {
  const user = await resolveRequestUser(req);
  if (!user) return NextResponse.json({ error: "請先登入" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const id = String(body?.id || "").trim();
  if (!id) return NextResponse.json({ error: "缺少領養帖編號" }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: existing, error: fetchErr } = await admin
    .from("pet_adoptions")
    .select("id, user_id, status")
    .eq("id", id)
    .maybeSingle();

  if (fetchErr || !existing) return NextResponse.json({ error: "找不到該領養帖" }, { status: 404 });
  if (existing.user_id !== user.id) {
    return NextResponse.json({ error: "只有發佈者可以更新此領養帖" }, { status: 403 });
  }

  const updates: Record<string, unknown> = {};
  if (body?.status !== undefined) {
    const nextStatus = String(body.status || "").trim();
    if (nextStatus !== "adopted" && nextStatus !== "approved") {
      return NextResponse.json({ error: "只可切換為「已領養」或「開放領養」" }, { status: 400 });
    }
    updates.status = nextStatus;
  }
  if (typeof body?.pet_name === "string" && body.pet_name.trim()) updates.pet_name = body.pet_name.trim();
  if (typeof body?.species === "string" && ["cat", "dog", "rabbit", "bird", "other"].includes(body.species)) {
    updates.species = body.species;
  }
  if (typeof body?.breed === "string") updates.breed = body.breed.trim() || null;
  if (typeof body?.gender === "string" && ["male", "female", "unknown"].includes(body.gender)) {
    updates.gender = body.gender;
  }
  if (typeof body?.age_text === "string") updates.age_text = body.age_text.trim() || null;
  if (typeof body?.district === "string" && body.district.trim()) updates.district = body.district.trim();
  if (typeof body?.organization_name === "string") updates.organization_name = body.organization_name.trim() || null;
  if (body?.external_apply_url !== undefined) updates.external_apply_url = sanitizeHttpUrl(body.external_apply_url);
  if (typeof body?.contact_info === "string") updates.contact_info = body.contact_info.trim() || null;
  if (typeof body?.story === "string" && body.story.trim()) updates.story = body.story.trim();
  if (body?.image_url !== undefined) {
    const cleanImg = sanitizeHttpUrl(body.image_url);
    updates.image_url = cleanImg;
    if (cleanImg) updates.image_urls = [cleanImg];
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "沒有需要更新的內容" }, { status: 400 });
  }

  const { data, error } = await admin
    .from("pet_adoptions")
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, item: data as AdoptionRow });
}

export async function DELETE(req: NextRequest) {
  const user = await resolveRequestUser(req);
  if (!user) return NextResponse.json({ error: "請先登入" }, { status: 401 });

  const id = String(new URL(req.url).searchParams.get("id") || "").trim();
  if (!id) return NextResponse.json({ error: "缺少領養帖編號" }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: existing } = await admin
    .from("pet_adoptions")
    .select("id, user_id")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "找不到該領養帖" }, { status: 404 });
  if (existing.user_id !== user.id) {
    return NextResponse.json({ error: "只有發佈者可以刪除此領養帖" }, { status: 403 });
  }

  const { error } = await admin.from("pet_adoptions").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
