export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { canViewQaRecordsServer, isQaTestRecord } from "@/lib/qa-filter";
import { loadFreeSampleClaims, loadFreeSampleMetaMap } from "@/lib/shop/free-samples";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type ShopProductItem = {
  id: string;
  place_id: string;
  title: string;
  description: string;
  price_hkd: number;
  original_price_hkd: number | null;
  badge_text: string | null;
  image_url: string | null;
  purchase_url: string | null;
  whatsapp_number: string | null;
  created_at: string;
  place: {
    id: string;
    name: string;
    district: string;
    category_id: string;
    category_name: string;
    category_icon: string;
    plan_tier: "free" | "pro" | "featured";
    is_featured: boolean;
    featured_until: string | null;
    phone: string;
    merchant_id: string | null;
  };
  isFeaturedPriority: boolean;
  sample_quota?: number | null;
  sample_expires_at?: string | null;
  sample_claimed_count?: number;
  sample_remaining?: number | null;
};

function isFeaturedActive(place: {
  plan_tier?: string | null;
  is_featured?: boolean | null;
  featured_until?: string | null;
}) {
  if (place.featured_until) {
    const exp = Date.parse(place.featured_until);
    if (Number.isFinite(exp) && exp < Date.now()) {
      return place.plan_tier === "featured";
    }
  }
  return Boolean(place.is_featured) || place.plan_tier === "featured";
}

export async function GET(req: NextRequest) {
  const showQa = await canViewQaRecordsServer(req);
  const admin = supabaseAdmin();

  const { data: products, error } = await admin
    .from("merchant_products")
    .select(
      "id, place_id, title, description, price_hkd, original_price_hkd, badge_text, image_url, purchase_url, whatsapp_number, created_at",
    )
    .eq("is_active", true)
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    if (error.message.includes("merchant_products") || error.code === "42P01") {
      return NextResponse.json({ ok: true, migrationPending: true, items: [], categories: [] });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const placeIds = Array.from(new Set((products ?? []).map((p) => p.place_id).filter(Boolean)));
  if (placeIds.length === 0) {
    return NextResponse.json({ ok: true, migrationPending: false, items: [], categories: [] });
  }

  const [{ data: places }, { data: cats }, sampleMetaMap, sampleClaims] = await Promise.all([
    admin
      .from("guide_places")
      .select("id, name, district, category_id, merchant_id, plan_tier, is_featured, featured_until, metadata")
      .in("id", placeIds),
    admin.from("guide_categories").select("id, name, icon").order("sort_order", { ascending: true }),
    loadFreeSampleMetaMap(),
    loadFreeSampleClaims(),
  ]);

  const sampleClaimCountMap = new Map<string, number>();
  for (const cl of sampleClaims) {
    sampleClaimCountMap.set(cl.product_id, (sampleClaimCountMap.get(cl.product_id) ?? 0) + 1);
  }

  const catMap = new Map(
    (cats ?? []).map((c) => [c.id, { name: String(c.name || ""), icon: String(c.icon || "🛍️") }]),
  );
  const placeMap = new Map((places ?? []).map((p) => [p.id, p]));

  const items: ShopProductItem[] = [];
  for (const prod of products ?? []) {
    const place = placeMap.get(prod.place_id);
    if (!place) continue;
    const tier = String(place.plan_tier || "free") as "free" | "pro" | "featured";
    const featured = isFeaturedActive(place);

    const cat = catMap.get(place.category_id);
    const meta =
      place.metadata && typeof place.metadata === "object" && !Array.isArray(place.metadata)
        ? (place.metadata as Record<string, unknown>)
        : {};

    items.push({
      id: prod.id,
      place_id: prod.place_id,
      title: prod.title,
      description: prod.description || "",
      price_hkd: Number(prod.price_hkd),
      original_price_hkd: prod.original_price_hkd != null ? Number(prod.original_price_hkd) : null,
      badge_text: prod.badge_text || null,
      image_url: prod.image_url || null,
      purchase_url: prod.purchase_url || null,
      whatsapp_number: prod.whatsapp_number || null,
      created_at: prod.created_at,
      place: {
        id: place.id,
        name: place.name,
        district: place.district || "全港",
        category_id: place.category_id,
        category_name: cat?.name || "寵物商戶",
        category_icon: cat?.icon || "🛍️",
        plan_tier: tier,
        is_featured: Boolean(place.is_featured),
        featured_until: place.featured_until ?? null,
        phone: String(meta.phone ?? "").trim(),
        merchant_id: place.merchant_id ? String(place.merchant_id) : null,
      },
      isFeaturedPriority: featured,
      sample_quota: sampleMetaMap[prod.id]?.quota ?? null,
      sample_expires_at: sampleMetaMap[prod.id]?.expires_at ?? null,
      sample_claimed_count: sampleClaimCountMap.get(prod.id) ?? 0,
      sample_remaining:
        sampleMetaMap[prod.id]?.quota != null
          ? Math.max(0, Number(sampleMetaMap[prod.id].quota) - (sampleClaimCountMap.get(prod.id) ?? 0))
          : null,
    });
  }

  // Featured merchants float to the top, then Pro, then Free; newest first within same tier
  const tierWeight = (item: ShopProductItem) =>
    item.isFeaturedPriority ? 3 : item.place.plan_tier === "pro" ? 2 : 1;
  items.sort((a, b) => {
    const diff = tierWeight(b) - tierWeight(a);
    if (diff !== 0) return diff;
    return Date.parse(b.created_at) - Date.parse(a.created_at);
  });

  const filteredItems = showQa
    ? items
    : items.filter((i) => !isQaTestRecord(i.title, i.description, i.place.name));

  const activeCategoryIds = new Set(filteredItems.map((i) => i.place.category_id));
  const categories = (cats ?? []).filter((c) => activeCategoryIds.has(c.id));

  return NextResponse.json({
    ok: true,
    migrationPending: false,
    items: filteredItems,
    categories,
  });
}
