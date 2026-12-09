export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import { PET_SERVICE_CATEGORIES } from "@/lib/services/constants";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function GET(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status")?.trim() || "";
  const type = searchParams.get("type")?.trim() || "";

  const admin = supabaseAdmin();
  let query = admin
    .from("guide_submissions")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (status && status !== "all") query = query.eq("status", status);
  if (type && type !== "all") query = query.eq("submission_type", type);

  const { data, error } = await query;

  if (error) {
    if (error.message.includes("guide_submissions") || error.code === "42P01") {
      return NextResponse.json({ ok: true, migrationPending: true, items: [] });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, migrationPending: false, items: data ?? [] });
}

export async function PATCH(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const id = String(body?.id ?? "").trim();
  if (!id) return NextResponse.json({ error: "Missing submission id" }, { status: 400 });

  const admin = supabaseAdmin();
  const action = String(body?.action ?? "").trim();

  if (action === "approve_create_place") {
    const { data: sub, error: fetchErr } = await admin
      .from("guide_submissions")
      .select("*")
      .eq("id", id)
      .single();
    if (fetchErr || !sub) {
      return NextResponse.json({ error: fetchErr?.message || "找不到該筆申請" }, { status: 404 });
    }

    // Check if this submission belongs to non-location Pet Services (/services)
    const rawCatName = String(sub.category_name ?? "").replace(/^服務｜/, "").trim();
    const matchedServiceCat = !sub.category_id
      ? PET_SERVICE_CATEGORIES.find(
          (c) => c.label === rawCatName || c.shortLabel === rawCatName || c.key === rawCatName,
        )
      : null;

    if (matchedServiceCat) {
      const areas = String(sub.address ?? sub.district ?? "全港適用")
        .split(/[,，、/]/)
        .map((s) => s.trim())
        .filter(Boolean);

      const { data: createdService, error: svcErr } = await admin
        .from("pet_services")
        .insert({
          category: matchedServiceCat.key,
          name: sub.place_name,
          tagline: null,
          description: sub.details,
          service_areas: areas.length > 0 ? areas : ["全港適用"],
          highlights: [],
          price_note: sub.opening_hours || null,
          phone: sub.phone || null,
          whatsapp: sub.phone || sub.contact_phone || null,
          website_url: sub.website_url || null,
          is_featured: false,
          is_active: true,
          sort_order: 100,
        })
        .select("id, name")
        .single();

      if (svcErr) {
        return NextResponse.json({ error: `建立寵物服務失敗：${svcErr.message}` }, { status: 500 });
      }

      const { data: updatedSub, error: updErr } = await admin
        .from("guide_submissions")
        .update({
          status: "approved",
          admin_note: String(body?.admin_note ?? "").trim() || "已批准並自動上架至「保險・Call車・上門」服務名錄",
          updated_at: new Date().toISOString(),
        })
        .eq("id", id)
        .select("*")
        .single();

      if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });
      return NextResponse.json({ ok: true, item: updatedSub, createdService });
    }

    // Resolve category_id (fallback to first available category if not specified)
    let categoryId = sub.category_id as string | null;
    if (!categoryId) {
      const { data: cats } = await admin
        .from("guide_categories")
        .select("id, name")
        .order("sort_order", { ascending: true });
      const matched =
        (cats ?? []).find((c) => sub.category_name && c.name === sub.category_name) ?? (cats ?? [])[0];
      categoryId = matched?.id ?? null;
    }
    if (!categoryId) {
      return NextResponse.json({ error: "找不到可用指南大分類，請先建立分類" }, { status: 400 });
    }

    // Resolve default subcategory for that category
    const { data: subs } = await admin
      .from("guide_subcategories")
      .select("id")
      .eq("category_id", categoryId)
      .order("sort_order", { ascending: true })
      .limit(1);
    const subcategoryId = subs?.[0]?.id ?? null;
    if (!subcategoryId) {
      return NextResponse.json({ error: "該大分類尚未建立子分類，無法自動入庫" }, { status: 400 });
    }

    const insertPayload: Record<string, unknown> = {
      category_id: categoryId,
      subcategory_id: subcategoryId,
      subcategory_ids: [subcategoryId],
      name: sub.place_name,
      district: sub.district || "油尖旺區",
      address: sub.address || "待補詳細地址",
      opening_hours: sub.opening_hours || null,
      facility_tag_ids: [],
      has_grass: false,
      has_wash_station: false,
      has_fencing: false,
      has_parking: false,
      metadata: {
        ...(sub.phone ? { phone: sub.phone } : {}),
        ...(sub.website_url ? { website_url: sub.website_url } : {}),
        description: sub.details,
        submission_source: sub.submission_type,
      },
    };

    // If merchant submitted while logged in, bind ownership immediately!
    if (sub.submission_type === "merchant_new_place" && sub.user_id) {
      insertPayload.merchant_id = sub.user_id;
      insertPayload.business_status = "verified";
    }

    const { data: createdPlace, error: createErr } = await admin
      .from("guide_places")
      .insert(insertPayload)
      .select("id, name")
      .single();

    if (createErr) {
      return NextResponse.json({ error: `建立地點失敗：${createErr.message}` }, { status: 500 });
    }

    const { data: updatedSub, error: updErr } = await admin
      .from("guide_submissions")
      .update({
        status: "approved",
        created_place_id: createdPlace.id,
        admin_note: String(body?.admin_note ?? "").trim() || "已批准並自動建立至指南地點管理",
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("*")
      .single();

    if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });
    return NextResponse.json({ ok: true, item: updatedSub, createdPlace });
  }

  // Standard status / admin_note update
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (
    body?.status !== undefined &&
    ["pending", "approved", "resolved", "rejected"].includes(String(body.status))
  ) {
    updates.status = String(body.status);
  }
  if (body?.admin_note !== undefined) {
    updates.admin_note = String(body.admin_note ?? "").trim() || null;
  }

  const { data, error } = await admin
    .from("guide_submissions")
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
  if (!id) return NextResponse.json({ error: "Missing submission id" }, { status: 400 });

  const admin = supabaseAdmin();
  const { error } = await admin.from("guide_submissions").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
