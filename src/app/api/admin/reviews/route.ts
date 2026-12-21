export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import { supabaseAdmin } from "@/lib/supabase/admin";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const url = new URL(req.url);
  const q = String(url.searchParams.get("q") || "").trim().toLowerCase();

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("guide_place_reviews")
    .select(
      "id,place_id,user_id,author_name,rating,content,is_hidden,merchant_reply,merchant_replied_at,created_at,guide_places(id,name,district)",
    )
    .order("created_at", { ascending: false })
    .limit(150);

  if (error) {
    if (error.message.includes("guide_place_reviews") || error.code === "42P01") {
      return NextResponse.json({ ok: true, items: [] });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const normalized = (data ?? []).map((row: Record<string, unknown>) => {
    const placeObj = Array.isArray(row.guide_places) ? row.guide_places[0] : row.guide_places;
    const place = (placeObj && typeof placeObj === "object" ? placeObj : null) as {
      id?: string;
      name?: string;
      district?: string;
    } | null;
    return {
      id: String(row.id),
      place_id: String(row.place_id),
      place_name: String(place?.name || "未知地點"),
      place_district: String(place?.district || ""),
      author_name: String(row.author_name || "會員"),
      rating: Number(row.rating || 5),
      content: String(row.content || ""),
      is_hidden: Boolean(row.is_hidden),
      merchant_reply: row.merchant_reply ? String(row.merchant_reply) : null,
      created_at: String(row.created_at || ""),
    };
  });

  const filtered = q
    ? normalized.filter((r) =>
        `${r.place_name} ${r.author_name} ${r.content} ${r.merchant_reply || ""}`
          .toLowerCase()
          .includes(q),
      )
    : normalized;

  return NextResponse.json(
    { ok: true, items: filtered },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function DELETE(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const url = new URL(req.url);
  const reviewId = String(url.searchParams.get("id") || "").trim();
  if (!UUID_RE.test(reviewId)) {
    return NextResponse.json({ error: "無效的評論編號" }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const { error } = await admin.from("guide_place_reviews").delete().eq("id", reviewId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ ok: true });
}
