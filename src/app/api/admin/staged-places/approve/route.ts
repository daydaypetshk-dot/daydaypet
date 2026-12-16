export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import { supabaseAdmin } from "@/lib/supabase/admin";

type StagedRow = {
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
  source: string;
  status: "pending" | "approved" | "rejected";
};

const STAGED_SELECT =
  "id,category_id,subcategory_id,subcategory_ids,name,district,address,opening_hours,plus_code,latitude,longitude,image_url,image_urls,facility_tag_ids,has_grass,has_wash_station,has_fencing,has_parking,metadata,source,status";

function toGuidePlacePayload(row: StagedRow) {
  return {
    category_id: row.category_id,
    subcategory_id: (Array.isArray(row.subcategory_ids) && row.subcategory_ids[0]) || row.subcategory_id,
    subcategory_ids:
      Array.isArray(row.subcategory_ids) && row.subcategory_ids.length > 0
        ? row.subcategory_ids
        : [row.subcategory_id],
    name: row.name,
    district: row.district,
    address: row.address,
    opening_hours: row.opening_hours,
    plus_code: row.plus_code,
    latitude: row.latitude,
    longitude: row.longitude,
    image_url: row.image_url,
    image_urls: Array.isArray(row.image_urls) ? row.image_urls : row.image_url ? [row.image_url] : [],
    facility_tag_ids: Array.isArray(row.facility_tag_ids) ? row.facility_tag_ids : [],
    has_grass: row.has_grass,
    has_wash_station: row.has_wash_station,
    has_fencing: row.has_fencing,
    has_parking: row.has_parking,
    metadata: row.metadata ?? {},
    source: row.source || "external",
  };
}

export async function POST(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const url = new URL(req.url);
  const singleId = String(url.searchParams.get("id") || "").trim();

  let ids: string[] = [];
  if (singleId) {
    ids = [singleId];
  } else {
    const body = (await req.json().catch(() => null)) as { ids?: unknown } | null;
    if (Array.isArray(body?.ids)) {
      ids = Array.from(new Set(body.ids.map((v) => String(v ?? "").trim()).filter(Boolean)));
    }
  }

  if (ids.length === 0) {
    return NextResponse.json({ error: "Missing id or ids" }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const staged = await admin.from("staged_places").select(STAGED_SELECT).in("id", ids);
  if (staged.error) return NextResponse.json({ error: staged.error.message }, { status: 400 });

  const rows = ((staged.data ?? []) as StagedRow[]).filter((r) => r.status === "pending");
  if (rows.length === 0) {
    return NextResponse.json({ error: "沒有可批准的待審核記錄（只可批准 pending 狀態）" }, { status: 400 });
  }

  // Prevent accidentally re-importing previously delisted merchants
  const { data: delistedSetting } = await admin
    .from("system_settings")
    .select("value")
    .eq("key", "delisted_guide_places")
    .maybeSingle();
  const delistedNames = new Set<string>(
    (() => {
      try {
        const parsed = JSON.parse(String(delistedSetting?.value || "[]"));
        return Array.isArray(parsed)
          ? parsed.map((x: { name?: string }) => String(x?.name || "").trim().toLowerCase()).filter(Boolean)
          : [];
      } catch {
        return [];
      }
    })(),
  );
  const blocked = rows.filter((r) => delistedNames.has(String(r.name || "").trim().toLowerCase()));
  if (blocked.length > 0) {
    return NextResponse.json(
      {
        error: `以下商戶曾要求下架並記錄在案，系統已自動攔截避免重新上架：${blocked.map((b) => b.name).join("、")}`,
      },
      { status: 409 },
    );
  }

  const payloads = rows.map(toGuidePlacePayload);
  const inserted = await admin
    .from("guide_places")
    .upsert(payloads, { onConflict: "name,address" })
    .select("id");

  if (inserted.error) return NextResponse.json({ error: inserted.error.message }, { status: 400 });

  const approvedIds = rows.map((r) => r.id);
  const updated = await admin.from("staged_places").update({ status: "approved" }).in("id", approvedIds);
  if (updated.error) return NextResponse.json({ error: updated.error.message }, { status: 400 });

  return NextResponse.json({
    ok: true,
    approvedCount: approvedIds.length,
    guide_place_id: inserted.data?.[0]?.id ?? null,
  });
}
