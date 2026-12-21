export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { getSignedInUserServer, getUserRoleServer } from "@/lib/auth/role";
import { loadFreeSampleMetaMap, saveFreeSampleMeta } from "@/lib/shop/free-samples";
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
  sample_quota?: number | null;
  sample_expires_at?: string | null;
};

import { MERCHANT_PRODUCT_LIMITS } from "@/lib/merchant/plans";

const FREE_MAX_PRODUCTS = MERCHANT_PRODUCT_LIMITS.free ?? 5;
const PRO_MAX_PRODUCTS = MERCHANT_PRODUCT_LIMITS.pro ?? 30;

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

    const sampleMetaMap = await loadFreeSampleMetaMap();
    const enrichedItems = ((data ?? []) as MerchantProductRow[]).map((row) => ({
      ...row,
      sample_quota: sampleMetaMap[row.id]?.quota ?? null,
      sample_expires_at: sampleMetaMap[row.id]?.expires_at ?? null,
    }));

    return NextResponse.json(
      {
        ok: true,
        migrationPending: false,
        planTier: auth.planTier,
        maxAllowed:
          auth.planTier === "featured"
            ? null
            : auth.planTier === "pro"
              ? PRO_MAX_PRODUCTS
              : FREE_MAX_PRODUCTS,
        items: enrichedItems,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  // Public storefront read
  const { data: place } = await admin
    .from("guide_places")
    .select("id, plan_tier")
    .eq("id", placeId)
    .maybeSingle();

  const tier = String(place?.plan_tier || "free");
  const publicLimit = tier === "featured" ? 100 : tier === "pro" ? PRO_MAX_PRODUCTS : FREE_MAX_PRODUCTS;

  const { data, error } = await admin
    .from("merchant_products")
    .select("*")
    .eq("place_id", placeId)
    .eq("is_active", true)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false })
    .limit(publicLimit);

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

  const admin = supabaseAdmin();
  if (!auth.isAdmin && auth.planTier !== "featured") {
    const tierLimit = auth.planTier === "pro" ? PRO_MAX_PRODUCTS : FREE_MAX_PRODUCTS;
    const { count } = await admin
      .from("merchant_products")
      .select("id", { count: "exact", head: true })
      .eq("place_id", placeId);
    if ((count ?? 0) >= tierLimit) {
      const msg =
        auth.planTier === "pro"
          ? `Pro 專業商戶版最多可上架 ${PRO_MAX_PRODUCTS} 件產品／套餐，升級精選置頂推廣版（HK$398/月）即可無限上架！`
          : `免費認證商戶最多可上架 ${FREE_MAX_PRODUCTS} 件產品／套餐，升級 Pro 專業商戶版（HK$198/月）可上架最多 ${PRO_MAX_PRODUCTS} 件！`;
      return NextResponse.json({ error: msg }, { status: 403 });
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

  const created = data as MerchantProductRow;
  const rawQuota = body.sample_quota !== undefined && body.sample_quota !== "" && body.sample_quota !== null
    ? Number(body.sample_quota)
    : null;
  const sampleQuota = rawQuota != null && Number.isFinite(rawQuota) && rawQuota > 0 ? Math.floor(rawQuota) : null;
  const sampleExpiresAt =
    typeof body.sample_expires_at === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.sample_expires_at.trim())
      ? body.sample_expires_at.trim()
      : null;

  if (sampleQuota != null || sampleExpiresAt != null) {
    await saveFreeSampleMeta(created.id, { quota: sampleQuota, expires_at: sampleExpiresAt });
    created.sample_quota = sampleQuota;
    created.sample_expires_at = sampleExpiresAt;
  }

  return NextResponse.json({ ok: true, item: created });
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

  const updated = data as MerchantProductRow;
  if (body && ("sample_quota" in body || "sample_expires_at" in body)) {
    const rawQuota =
      body.sample_quota !== undefined && body.sample_quota !== "" && body.sample_quota !== null
        ? Number(body.sample_quota)
        : null;
    const sampleQuota =
      rawQuota != null && Number.isFinite(rawQuota) && rawQuota > 0 ? Math.floor(rawQuota) : null;
    const sampleExpiresAt =
      typeof body.sample_expires_at === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.sample_expires_at.trim())
        ? body.sample_expires_at.trim()
        : null;
    await saveFreeSampleMeta(updated.id, { quota: sampleQuota, expires_at: sampleExpiresAt });
    updated.sample_quota = sampleQuota;
    updated.sample_expires_at = sampleExpiresAt;
  }

  return NextResponse.json({ ok: true, item: updated });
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
