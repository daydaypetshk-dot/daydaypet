export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function GET() {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const admin = supabaseAdmin();
  const { data: coupons, error } = await admin
    .from("merchant_coupons")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    if (error.message.includes("merchant_coupons") || error.code === "42P01") {
      return NextResponse.json({ ok: true, migrationPending: true, items: [] });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const placeIds = [...new Set((coupons ?? []).map((c) => c.place_id).filter(Boolean))];
  const placeMap = new Map<string, { id: string; name: string; district: string; plan_tier: string }>();
  if (placeIds.length > 0) {
    const { data: places } = await admin
      .from("guide_places")
      .select("id,name,district,plan_tier")
      .in("id", placeIds);
    for (const p of places ?? []) {
      placeMap.set(p.id, p);
    }
  }

  const items = (coupons ?? []).map((c) => ({
    ...c,
    place: placeMap.get(c.place_id) ?? null,
  }));

  return NextResponse.json({ ok: true, migrationPending: false, items });
}

export async function PATCH(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const body = (await req.json().catch(() => null)) as { id?: string; is_active?: boolean } | null;
  const id = String(body?.id || "").trim();
  if (!id || typeof body?.is_active !== "boolean") {
    return NextResponse.json({ error: "參數不完整" }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("merchant_coupons")
    .update({ is_active: body.is_active })
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, item: data });
}

export async function DELETE(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const url = new URL(req.url);
  const id = String(url.searchParams.get("id") || "").trim();
  if (!id) return NextResponse.json({ error: "缺少優惠券編號" }, { status: 400 });

  const admin = supabaseAdmin();
  const { error } = await admin.from("merchant_coupons").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
