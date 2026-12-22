export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function GET(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const q = String(new URL(req.url).searchParams.get("q") || "").trim().toLowerCase();
  const admin = supabaseAdmin();

  const { data: products, error } = await admin
    .from("merchant_products")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);

  if (error) {
    if (error.message.includes("merchant_products") || error.code === "42P01") {
      return NextResponse.json({ ok: true, items: [] });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const placeIds = [...new Set((products ?? []).map((p) => p.place_id).filter(Boolean))];
  const placeMap = new Map<
    string,
    { id: string; name: string; district: string | null; plan_tier: string | null }
  >();
  if (placeIds.length > 0) {
    const { data: places } = await admin
      .from("guide_places")
      .select("id,name,district,plan_tier")
      .in("id", placeIds);
    for (const p of places ?? []) {
      placeMap.set(p.id, p);
    }
  }

  let items = (products ?? []).map((p) => ({
    ...p,
    place: placeMap.get(p.place_id) ?? null,
  }));

  if (q) {
    items = items.filter((item) => {
      const hay = [
        item.title,
        item.description,
        item.category,
        item.place?.name,
        item.place?.district,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }

  return NextResponse.json({ ok: true, items });
}

export async function PATCH(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const body = (await req.json().catch(() => null)) as {
    id?: string;
    is_active?: boolean;
  } | null;

  const id = String(body?.id || "").trim();
  if (!id || typeof body?.is_active !== "boolean") {
    return NextResponse.json({ error: "參數不完整" }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("merchant_products")
    .update({ is_active: body.is_active, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, item: data });
}

export async function DELETE(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const id = String(new URL(req.url).searchParams.get("id") || "").trim();
  if (!id) return NextResponse.json({ error: "缺少商品編號" }, { status: 400 });

  const admin = supabaseAdmin();
  const { error } = await admin.from("merchant_products").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Clean up any free sample claim records referencing this deleted product
  try {
    const { data: settingRow } = await admin
      .from("system_settings")
      .select("value")
      .eq("key", "free_sample_claims_v1")
      .maybeSingle();
    const raw = settingRow?.value;
    const parsed =
      typeof raw === "string"
        ? (JSON.parse(raw) as Array<{ product_id?: string }>)
        : Array.isArray(raw)
          ? (raw as Array<{ product_id?: string }>)
          : null;
    if (Array.isArray(parsed)) {
      const filtered = parsed.filter((c) => c.product_id !== id);
      if (filtered.length !== parsed.length) {
        await admin.from("system_settings").upsert(
          {
            key: "free_sample_claims_v1",
            value: JSON.stringify(filtered),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "key" },
        );
      }
    }
  } catch {
    // Non-blocking cleanup
  }

  return NextResponse.json({ ok: true });
}
