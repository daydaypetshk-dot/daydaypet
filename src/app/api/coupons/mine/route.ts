export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { getSignedInUserServer } from "@/lib/auth/role";
import { supabaseAdmin } from "@/lib/supabase/admin";

async function resolveUser(req: NextRequest) {
  const cookieUser = await getSignedInUserServer();
  if (cookieUser) return cookieUser;
  const auth = req.headers.get("authorization") || "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  const { data } = await supabaseAdmin().auth.getUser(token).catch(() => ({ data: { user: null } }));
  return data?.user ?? null;
}

export async function GET(req: NextRequest) {
  const user = await resolveUser(req);
  if (!user) return NextResponse.json({ error: "請先登入查看已領優惠券" }, { status: 401 });

  const admin = supabaseAdmin();
  const { data: claims, error } = await admin
    .from("coupon_claims")
    .select("id,coupon_id,place_id,claim_code,status,claimed_at,redeemed_at")
    .eq("user_id", user.id)
    .order("claimed_at", { ascending: false })
    .limit(100);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rows = claims ?? [];
  const couponIds = Array.from(new Set(rows.map((r) => r.coupon_id).filter(Boolean)));
  const placeIds = Array.from(new Set(rows.map((r) => r.place_id).filter(Boolean)));

  const [couponsRes, placesRes] = await Promise.all([
    couponIds.length > 0
      ? admin.from("merchant_coupons").select("id,title,discount_label,expires_at").in("id", couponIds)
      : Promise.resolve({ data: [] }),
    placeIds.length > 0
      ? admin.from("guide_places").select("id,name,district,address").in("id", placeIds)
      : Promise.resolve({ data: [] }),
  ]);

  const couponMap = new Map((couponsRes.data ?? []).map((c) => [c.id, c]));
  const placeMap = new Map((placesRes.data ?? []).map((p) => [p.id, p]));

  const items = rows.map((r) => {
    const c = couponMap.get(r.coupon_id);
    const p = placeMap.get(r.place_id);
    return {
      ...r,
      coupon_title: c?.title || "商戶優惠券",
      discount_label: c?.discount_label || "",
      expires_at: c?.expires_at || null,
      place_name: p?.name || "合作商戶",
      place_address: p?.address || "",
    };
  });

  return NextResponse.json({ ok: true, items }, { headers: { "Cache-Control": "no-store" } });
}
