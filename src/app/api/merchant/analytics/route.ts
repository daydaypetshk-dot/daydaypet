export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { getSignedInUserServer, getUserRoleServer } from "@/lib/auth/role";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type MerchantAnalyticsSummary = {
  days30: {
    view: number;
    call: number;
    navigate: number;
    whatsapp_order: number;
    shop_click: number;
    booking: number;
    website: number;
    totalLeads: number;
  };
  allTimeTotal: number;
};

export async function GET(req: NextRequest) {
  const user = await getSignedInUserServer();
  if (!user) return NextResponse.json({ error: "請先登入" }, { status: 401 });

  const placeId = String(new URL(req.url).searchParams.get("placeId") || "").trim();
  if (!placeId) return NextResponse.json({ error: "Missing placeId" }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: place } = await admin
    .from("guide_places")
    .select("id, merchant_id")
    .eq("id", placeId)
    .maybeSingle();

  if (!place) return NextResponse.json({ error: "找不到地點" }, { status: 404 });

  const role = await getUserRoleServer(user.id, user.email);
  if (place.merchant_id !== user.id && role !== "admin") {
    return NextResponse.json({ error: "沒有權限查看此商戶數據" }, { status: 403 });
  }

  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const { data: rows, error } = await admin
    .from("guide_place_events")
    .select("event_type, created_at")
    .eq("place_id", placeId)
    .limit(5000);

  if (error) {
    if (error.message.includes("guide_place_events") || error.code === "42P01") {
      return NextResponse.json({
        ok: true,
        migrationPending: true,
        summary: {
          days30: {
            view: 0,
            call: 0,
            navigate: 0,
            whatsapp_order: 0,
            shop_click: 0,
            booking: 0,
            website: 0,
            totalLeads: 0,
          },
          allTimeTotal: 0,
        } satisfies MerchantAnalyticsSummary,
      });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const days30 = {
    view: 0,
    call: 0,
    navigate: 0,
    whatsapp_order: 0,
    shop_click: 0,
    booking: 0,
    website: 0,
    totalLeads: 0,
  };

  for (const row of rows ?? []) {
    if (row.created_at < thirtyDaysAgo) continue;
    const t = String(row.event_type);
    if (t === "view") days30.view += 1;
    else if (t === "call") days30.call += 1;
    else if (t === "navigate") days30.navigate += 1;
    else if (t === "whatsapp_order") days30.whatsapp_order += 1;
    else if (t === "shop_click") days30.shop_click += 1;
    else if (t === "booking") days30.booking += 1;
    else if (t === "website") days30.website += 1;
  }

  days30.totalLeads =
    days30.call + days30.navigate + days30.whatsapp_order + days30.shop_click + days30.booking + days30.website;

  return NextResponse.json({
    ok: true,
    migrationPending: false,
    summary: {
      days30,
      allTimeTotal: (rows ?? []).length,
    } satisfies MerchantAnalyticsSummary,
  });
}
