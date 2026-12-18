export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";

import { getSignedInUserServer } from "@/lib/auth/role";
import { supabaseAdmin } from "@/lib/supabase/admin";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return Array.from(new Set(value.map((v) => String(v ?? "").trim()).filter(Boolean)));
  }
  if (typeof value === "string") {
    return Array.from(
      new Set(
        value
          .split(/[,，、|/]/g)
          .map((v) => v.trim())
          .filter(Boolean),
      ),
    );
  }
  return [];
}

export async function GET() {
  const user = await getSignedInUserServer();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const admin = supabaseAdmin();

  // Auto-bind any approved new-store places submitted with this user's email before they registered
  const userEmail = String(user.email || "").trim().toLowerCase();
  if (userEmail) {
    try {
      const { data: unboundPlaces } = await admin
        .from("guide_places")
        .select("id,metadata")
        .is("merchant_id", null)
        .filter("metadata->>merchant_contact_email", "eq", userEmail);
      if (Array.isArray(unboundPlaces) && unboundPlaces.length > 0) {
        await admin
          .from("guide_places")
          .update({ merchant_id: user.id, business_status: "claimed" })
          .in("id", unboundPlaces.map((p) => p.id));
      }
    } catch {}
  }

  let { data: places, error } = await admin
    .from("guide_places")
    .select(
      "id,name,district,address,opening_hours,image_url,image_urls,metadata,business_status,plan_tier,is_featured,featured_until,promo_title,promo_description",
    )
    .eq("merchant_id", user.id)
    .order("name", { ascending: true });

  if (error && error.message.includes("column")) {
    const fallback = await admin
      .from("guide_places")
      .select("id,name,district,address,opening_hours,image_url,image_urls,metadata,business_status")
      .eq("merchant_id", user.id)
      .order("name", { ascending: true });
    places = (fallback.data ?? []).map((p) => ({
      ...p,
      plan_tier: "free",
      is_featured: false,
      featured_until: null,
      promo_title: null,
      promo_description: null,
    }));
    error = fallback.error;
  }

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ places: places ?? [] });
}

export async function PATCH(req: NextRequest) {
  const user = await getSignedInUserServer();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as {
    placeId?: string;
    opening_hours?: string | null;
    phone?: string;
    website?: string;
    booking_url?: string;
    editorial_summary?: string;
    is_24h_emergency?: boolean;
    specialist_services?: string[] | string;
    pet_types_supported?: string[] | string;
    promo_title?: string | null;
    promo_description?: string | null;
  } | null;

  const placeId = String(body?.placeId ?? "").trim();
  if (!UUID_RE.test(placeId)) {
    return NextResponse.json({ error: "Invalid placeId" }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const { data: existing, error: lookupErr } = await admin
    .from("guide_places")
    .select("id,merchant_id,metadata,plan_tier,is_featured")
    .eq("id", placeId)
    .maybeSingle();

  if (lookupErr) return NextResponse.json({ error: lookupErr.message }, { status: 500 });
  if (!existing || String(existing.merchant_id || "") !== user.id) {
    return NextResponse.json({ error: "你沒有權限編輯此商戶資料。" }, { status: 403 });
  }

  const currentMeta =
    existing.metadata && typeof existing.metadata === "object" && !Array.isArray(existing.metadata)
      ? (existing.metadata as Record<string, unknown>)
      : {};

  // Preserve Google rating/review_count/place_id so merchants cannot tamper with third-party scores
  const nextMeta: Record<string, unknown> = {
    ...currentMeta,
    phone: body?.phone !== undefined ? String(body.phone).trim() : currentMeta.phone ?? "",
    website: body?.website !== undefined ? String(body.website).trim() : currentMeta.website ?? "",
    booking_url: body?.booking_url !== undefined ? String(body.booking_url).trim() : currentMeta.booking_url ?? "",
    editorial_summary:
      body?.editorial_summary !== undefined
        ? String(body.editorial_summary).trim()
        : currentMeta.editorial_summary ?? "",
    is_24h_emergency:
      typeof body?.is_24h_emergency === "boolean"
        ? body.is_24h_emergency
        : Boolean(currentMeta.is_24h_emergency),
    specialist_services:
      body?.specialist_services !== undefined
        ? normalizeStringList(body.specialist_services)
        : currentMeta.specialist_services ?? [],
    pet_types_supported:
      body?.pet_types_supported !== undefined
        ? normalizeStringList(body.pet_types_supported)
        : currentMeta.pet_types_supported ?? [],
  };

  const updatePayload: Record<string, unknown> = {
    opening_hours:
      body?.opening_hours !== undefined ? String(body.opening_hours || "").trim() || null : undefined,
    metadata: nextMeta,
  };

  const isPaidTier = existing.plan_tier === "pro" || existing.plan_tier === "featured" || existing.is_featured === true;
  if (body?.promo_title !== undefined || body?.promo_description !== undefined) {
    if (!isPaidTier) {
      return NextResponse.json(
        { error: "「商戶優惠橫幅」為 Pro／精選置頂方案專屬功能，請聯絡平台升級方案。" },
        { status: 403 },
      );
    }
    if (body.promo_title !== undefined) {
      updatePayload.promo_title = String(body.promo_title || "").trim() || null;
    }
    if (body.promo_description !== undefined) {
      updatePayload.promo_description = String(body.promo_description || "").trim() || null;
    }
  }

  const { data: updated, error: updateErr } = await admin
    .from("guide_places")
    .update(updatePayload)
    .eq("id", placeId)
    .eq("merchant_id", user.id)
    .select("id,name,opening_hours,metadata,plan_tier,is_featured,promo_title,promo_description")
    .single();

  if (updateErr) return NextResponse.json({ error: updateErr.message }, { status: 400 });
  return NextResponse.json({ ok: true, place: updated });
}
