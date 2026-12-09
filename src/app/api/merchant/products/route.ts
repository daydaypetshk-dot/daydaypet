export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { getSignedInUserServer, getUserRoleServer } from "@/lib/auth/role";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type MerchantProductRow = {
  id: string;
  place_id: string;
  merchant_id: string | null;
  title: string;
  description: string;
  price_hkd: number;
  original_price_hkd: number | null;
  badge_text: string | null;
  image_url: string | null;
  purchase_url: string | null;
  whatsapp_number: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

const PRO_MAX_PRODUCTS = 6;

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

async function authorizePlaceManager(placeId: string) {
  const user = await getSignedInUserServer();
  if (!user) return { ok: false as const, status: 401, error: "請先登入商戶帳號。" };

  const admin = supabaseAdmin();
  const { data: place, error } = await admin
    .from("guide_places")
    .select("id, merchant_id, plan_tier")
    .eq("id", placeId)
    .maybeSingle();

  if (error || !place) {
    return { ok: false as const, status: 404, error: "找不到對應的商戶地點。" };
  }

  const role = await getUserRoleServer(user.id, user.email);
  const isOwner = place.merchant_id === user.id;
  const isAdmin = role === "admin";
  if (!isOwner && !isAdmin) {
    return { ok: false as const, status: 403, error: "你沒有權限管理此商戶的 E-Shop 商品。" };
  }

  return {
    ok: true as const,
    user,
    isAdmin,
    planTier: (place.plan_tier || "free") as "free" | "pro" | "featured",
  };
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const placeId = String(url.searchParams.get("placeId") || "").trim();
  const manage = url.searchParams.get("manage") === "1";

  if (!placeId) {
    return NextResponse.json({ error: "Missing placeId" }, { status: 400 });
  }

  const admin = supabaseAdmin();

  if (manage) {
    const auth = await authorizePlaceManager(placeId);
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const { data, error } = await admin
      .from("merchant_products")
      .select("*")
      .eq("place_id", placeId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false });

    if (error) {
      if (error.message.includes("merchant_products") || error.code === "42P01") {
        return NextResponse.json({
          ok: true,
          migrationPending: true,
          planTier: auth.planTier,
          items: [],
        });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      migrationPending: false,
      planTier: auth.planTier,
      maxAllowed: auth.planTier === "featured" ? null : auth.planTier === "pro" ? PRO_MAX_PRODUCTS : 0,
      items: (data ?? []) as MerchantProductRow[],
    });
  }

  // Public storefront read
  const { data: place } = await admin
    .from("guide_places")
    .select("id, plan_tier")
    .eq("id", placeId)
    .maybeSingle();

  const tier = String(place?.plan_tier || "free");
  if (tier !== "pro" && tier !== "featured") {
    return NextResponse.json({ ok: true, migrationPending: false, items: [] });
  }

  const { data, error } = await admin
    .from("merchant_products")
    .select("*")
    .eq("place_id", placeId)
    .eq("is_active", true)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false })
    .limit(tier === "featured" ? 30 : PRO_MAX_PRODUCTS);

  if (error) {
    if (error.message.includes("merchant_products") || error.code === "42P01") {
      return NextResponse.json({ ok: true, migrationPending: true, items: [] });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    migrationPending: false,
    items: (data ?? []) as MerchantProductRow[],
  });
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "無效的請求內容" }, { status: 400 });

  const placeId = String(body.place_id ?? "").trim();
  if (!placeId) return NextResponse.json({ error: "缺少 place_id" }, { status: 400 });

  const auth = await authorizePlaceManager(placeId);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  if (auth.planTier === "free" && !auth.isAdmin) {
    return NextResponse.json(
      { error: "「🛍️ 商戶 E-Shop 商品櫥窗」為 Pro / Featured 付費方案專屬功能，請先升級商戶方案。" },
      { status: 403 },
    );
  }

  const admin = supabaseAdmin();
  if (auth.planTier === "pro" && !auth.isAdmin) {
    const { count } = await admin
      .from("merchant_products")
      .select("id", { count: "exact", head: true })
      .eq("place_id", placeId);
    if ((count ?? 0) >= PRO_MAX_PRODUCTS) {
      return NextResponse.json(
        { error: `Pro 方案最多可上架 ${PRO_MAX_PRODUCTS} 件商品／套餐，升級 Featured 即可無限上架！` },
        { status: 403 },
      );
    }
  }

  const title = String(body.title ?? "").trim();
  const description = String(body.description ?? "").trim();
  const price = Number(body.price_hkd);
  const origRaw = body.original_price_hkd !== undefined && body.original_price_hkd !== "" ? Number(body.original_price_hkd) : null;
  const original_price_hkd = origRaw != null && Number.isFinite(origRaw) && origRaw > 0 ? origRaw : null;

  if (!title) return NextResponse.json({ error: "請填寫商品或服務名稱" }, { status: 400 });
  if (!Number.isFinite(price) || price < 0) {
    return NextResponse.json({ error: "請輸入有效的港幣售價" }, { status: 400 });
  }

  const { data, error } = await admin
    .from("merchant_products")
    .insert({
      place_id: placeId,
      merchant_id: auth.user.id,
      title,
      description,
      price_hkd: price,
      original_price_hkd,
      badge_text: String(body.badge_text ?? "").trim() || null,
      image_url: sanitizeHttpUrl(body.image_url),
      purchase_url: sanitizeHttpUrl(body.purchase_url),
      whatsapp_number: String(body.whatsapp_number ?? "").trim() || null,
      is_active: true,
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, item: data as MerchantProductRow });
}

export async function PATCH(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const id = String(body?.id ?? "").trim();
  if (!id) return NextResponse.json({ error: "缺少商品 ID" }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: existing } = await admin
    .from("merchant_products")
    .select("id, place_id")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "找不到該商品" }, { status: 404 });

  const auth = await authorizePlaceManager(existing.place_id);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const patch: Record<string, unknown> = {};
  if (typeof body?.is_active === "boolean") patch.is_active = body.is_active;
  if (typeof body?.title === "string" && body.title.trim()) patch.title = body.title.trim();
  if (typeof body?.description === "string") patch.description = body.description.trim();
  if (body?.price_hkd !== undefined && Number.isFinite(Number(body.price_hkd))) {
    patch.price_hkd = Number(body.price_hkd);
  }

  const { data, error } = await admin
    .from("merchant_products")
    .update(patch)
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, item: data as MerchantProductRow });
}

export async function DELETE(req: NextRequest) {
  const url = new URL(req.url);
  const id = String(url.searchParams.get("id") || "").trim();
  if (!id) return NextResponse.json({ error: "缺少商品 ID" }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: existing } = await admin
    .from("merchant_products")
    .select("id, place_id")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "找不到該商品" }, { status: 404 });

  const auth = await authorizePlaceManager(existing.place_id);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { error } = await admin.from("merchant_products").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
