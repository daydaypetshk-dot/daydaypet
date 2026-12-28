export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = ["hkg1", "sin1", "hnd1"];

import { NextRequest, NextResponse } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import { supabaseAdmin } from "@/lib/supabase/admin";

const ALLOWED_STATUSES = new Set(["approved", "pending", "resolved"]);

const LIST_COLUMNS =
  "id,user_id,pet_name,pet_type,breed,case_type,status,district,location,manual_address,lost_time,features,phone,enable_privacy,image_url,source_type,source_url,source_link,latitude,longitude,timeline,created_at";

function isUserDirectReport(row: { user_id?: string | null; source_type?: string | null; source_url?: string | null }): boolean {
  const st = String(row.source_type || "").toLowerCase();
  if (st.startsWith("repost_")) return false;
  if (String(row.source_url || "").includes("facebook.com")) return false;
  return Boolean(row.user_id) || st === "owner" || st === "passerby" || st === "rescued_finder";
}

export async function GET(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const url = new URL(req.url);
  const statusParam = String(url.searchParams.get("status") || "approved").trim();
  const status = ALLOWED_STATUSES.has(statusParam) ? statusParam : "approved";
  const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 20) || 20));
  const q = String(url.searchParams.get("q") || "").trim().replace(/[%_,()]/g, "");
  const offset = (page - 1) * limit;

  const admin = supabaseAdmin();
  const singleId = String(url.searchParams.get("id") || "").trim();
  if (singleId) {
    const { data: pet, error: singleErr } = await admin
      .from("pets")
      .select("*")
      .eq("id", singleId)
      .maybeSingle();
    if (singleErr) {
      return NextResponse.json({ error: singleErr.message }, { status: 500 });
    }
    return NextResponse.json(
      { ok: true, pet: pet ?? null },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  let listQuery = admin
    .from("pets")
    .select(LIST_COLUMNS, { count: "exact" })
    .order("created_at", { ascending: false });

  listQuery =
    status === "resolved"
      ? listQuery.in("status", ["resolved", "reunited"])
      : listQuery.eq("status", status);

  if (q) {
    listQuery = listQuery.or(
      `pet_name.ilike.%${q}%,location.ilike.%${q}%,manual_address.ilike.%${q}%,breed.ilike.%${q}%,district.ilike.%${q}%,features.ilike.%${q}%,phone.ilike.%${q}%`,
    );
  }

  // Run paginated list query + 3 lightweight head-only tab count queries in parallel (single auth check)
  const [listRes, approvedCountRes, pendingCountRes, resolvedCountRes] = await Promise.all([
    listQuery.range(offset, offset + limit - 1),
    admin.from("pets").select("id", { count: "exact", head: true }).eq("status", "approved"),
    admin.from("pets").select("id", { count: "exact", head: true }).eq("status", "pending"),
    admin.from("pets").select("id", { count: "exact", head: true }).in("status", ["resolved", "reunited"]),
  ]);

  if (listRes.error) {
    return NextResponse.json({ error: listRes.error.message }, { status: 500 });
  }

  const rawItems = (listRes.data ?? []) as Array<Record<string, unknown>>;
  // For pending queue: prioritize direct user reports at the very top
  const items =
    status === "pending"
      ? [...rawItems].sort((a, b) => {
          const ua = isUserDirectReport(a) ? 1 : 0;
          const ub = isUserDirectReport(b) ? 1 : 0;
          if (ub !== ua) return ub - ua;
          return Date.parse(String(b.created_at || 0)) - Date.parse(String(a.created_at || 0));
        })
      : rawItems;

  return NextResponse.json(
    {
      ok: true,
      items,
      total: listRes.count ?? items.length,
      page,
      limit,
      counts: {
        approved: approvedCountRes.count ?? 0,
        pending: pendingCountRes.count ?? 0,
        resolved: resolvedCountRes.count ?? 0,
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
