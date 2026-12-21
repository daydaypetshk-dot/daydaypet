export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";

import { canViewQaRecordsServer, isQaTestRecord } from "@/lib/qa-filter";
import { supabaseAdmin } from "@/lib/supabase/admin";

type GuidePlaceRow = {
  id: string;
  category_id: string;
  subcategory_id: string;
  subcategory_ids: string[];
  name: string;
  district: string;
  address: string;
  opening_hours: string | null;
  plus_code: string | null;
  latitude: number | null;
  longitude: number | null;
  image_url: string | null;
  image_urls: string[];
  facility_tag_ids: string[];
  has_grass: boolean;
  has_wash_station: boolean;
  has_fencing: boolean;
  has_parking: boolean;
  metadata: unknown;
  merchant_id?: string | null;
  business_status?: "unclaimed" | "claimed";
  plan_tier?: "free" | "pro" | "featured";
  is_featured?: boolean;
  featured_until?: string | null;
  promo_title?: string | null;
  promo_description?: string | null;
};

const FULL_SELECT =
  "id,category_id,subcategory_id,subcategory_ids,name,district,address,opening_hours,plus_code,latitude,longitude,image_url,image_urls,facility_tag_ids,has_grass,has_wash_station,has_fencing,has_parking,metadata,merchant_id,business_status,plan_tier,is_featured,featured_until,promo_title,promo_description";

const BASE_SELECT =
  "id,category_id,subcategory_id,subcategory_ids,name,district,address,opening_hours,plus_code,latitude,longitude,image_url,image_urls,facility_tag_ids,has_grass,has_wash_station,has_fencing,has_parking,metadata,merchant_id,business_status";

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const categoryId = String(url.searchParams.get("category_id") || "").trim();
  const subcategoryId = String(url.searchParams.get("subcategory_id") || "").trim();
  const district = String(url.searchParams.get("district") || "").trim();

  const admin = supabaseAdmin();
  const buildQuery = (selectCols: string) => {
    let q = admin
      .from("guide_places")
      .select(selectCols)
      .order("district", { ascending: true })
      .order("name", { ascending: true });
    if (categoryId) q = q.eq("category_id", categoryId);
    if (subcategoryId) q = q.contains("subcategory_ids", [subcategoryId]);
    if (district) q = q.eq("district", district);
    return q;
  };

  let { data, error } = await buildQuery(FULL_SELECT);
  // Gracefully fall back if migration 046 hasn't been executed in Supabase yet
  if (error && error.message.includes("column")) {
    const fallback = await buildQuery(BASE_SELECT);
    data = fallback.data;
    error = fallback.error;
  }

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const showQa = await canViewQaRecordsServer(req);
  const rows = (data ?? []) as unknown as GuidePlaceRow[];
  const visibleRows = showQa
    ? rows
    : rows.filter((r) => !isQaTestRecord(r.name, r.address, r.promo_title));

  return NextResponse.json({ items: visibleRows });
}
