export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { getSignedInUserServer, getUserRoleServer } from "@/lib/auth/role";
import { canViewQaRecordsServer, isQaTestRecord } from "@/lib/qa-filter";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type MerchantCouponRow = {
  id: string;
  place_id: string;
  merchant_user_id: string | null;
  title: string;
  discount_label: string;
  description: string | null;
  terms: string | null;
  total_quota: number | null;
  claimed_count: number;
  redeemed_count: number;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
  isPromoted?: boolean;
  place?: {
    id: string;
    name: string;
    district: string;
    address: string;
    plan_tier: "free" | "pro" | "featured";
    is_featured: boolean;
  } | null;
};

export type CouponClaimRow = {
  id: string;
  coupon_id: string;
  place_id: string;
  claimant_name: string | null;
  claimant_phone: string | null;
  claim_code: string;
  status: "claimed" | "redeemed" | "cancelled";
  claimed_at: string;
  redeemed_at: string | null;
};

async function authorizeMerchantPlace(placeId: string) {
  const user = await getSignedInUserServer();
  if (!user) return { ok: false as const, status: 401, error: "請先登入商戶帳號" };
  const role = await getUserRoleServer(user.id, user.email);
  const admin = supabaseAdmin();
  const { data: place } = await admin
    .from("guide_places")
    .select("id, merchant_id, plan_tier")
    .eq("id", placeId)
    .maybeSingle();
  if (!place) return { ok: false as const, status: 404, error: "找不到該商戶" };
  if (role !== "admin" && place.merchant_id !== user.id) {
    return { ok: false as const, status: 403, error: "你沒有此商戶的管理權限" };
  }
  return { ok: true as const, user, isAdmin: role === "admin" };
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const placeId = String(url.searchParams.get("placeId") || "").trim();
  const manage = url.searchParams.get("manage") === "1";

  const admin = supabaseAdmin();

  if (manage && placeId) {
    const auth = await authorizeMerchantPlace(placeId);
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const [couponsRes, claimsRes] = await Promise.all([
      admin
        .from("merchant_coupons")
        .select("*")
        .eq("place_id", placeId)
        .order("created_at", { ascending: false })
        .limit(50),
      admin
        .from("coupon_claims")
        .select("id,coupon_id,place_id,claimant_name,claimant_phone,claim_code,status,claimed_at,redeemed_at")
        .eq("place_id", placeId)
        .order("claimed_at", { ascending: false })
        .limit(100),
    ]);

    if (couponsRes.error) {
      if (couponsRes.error.message.includes("merchant_coupons") || couponsRes.error.code === "42P01") {
        return NextResponse.json({ ok: true, migrationPending: true, coupons: [], claims: [] });
      }
      return NextResponse.json({ error: couponsRes.error.message }, { status: 500 });
    }

    const allClaims = (claimsRes.data ?? []) as CouponClaimRow[];
    const claimedByCoupon = new Map<string, number>();
    const redeemedByCoupon = new Map<string, number>();
    for (const cl of allClaims) {
      if (cl.status === "cancelled") continue;
      claimedByCoupon.set(cl.coupon_id, (claimedByCoupon.get(cl.coupon_id) ?? 0) + 1);
      if (cl.status === "redeemed") {
        redeemedByCoupon.set(cl.coupon_id, (redeemedByCoupon.get(cl.coupon_id) ?? 0) + 1);
      }
    }

    const liveCoupons = ((couponsRes.data ?? []) as MerchantCouponRow[]).map((c) => ({
      ...c,
      claimed_count: claimedByCoupon.get(c.id) ?? Number(c.claimed_count || 0),
      redeemed_count: redeemedByCoupon.get(c.id) ?? Number(c.redeemed_count || 0),
    }));

    return NextResponse.json(
      {
        ok: true,
        migrationPending: false,
        coupons: liveCoupons,
        claims: allClaims,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }

  // Public coupon wall: active & non-expired coupons; Pro/Featured promoted to top
  const todayIso = new Date().toISOString().slice(0, 10);
  const { data: coupons, error } = await admin
    .from("merchant_coupons")
    .select("*")
    .eq("is_active", true)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    if (error.message.includes("merchant_coupons") || error.code === "42P01") {
      return NextResponse.json({ ok: true, migrationPending: true, items: [] });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const showQa = await canViewQaRecordsServer(req);
  const activeCoupons = (coupons ?? []).filter((c) => {
    if (c.expires_at && String(c.expires_at) < todayIso) return false;
    if (!showQa && isQaTestRecord(c.title, c.description)) return false;
    return true;
  });
  const placeIds = Array.from(new Set(activeCoupons.map((c) => c.place_id).filter(Boolean)));

  const placeMap = new Map<string, MerchantCouponRow["place"]>();
  if (placeIds.length > 0) {
    const { data: places } = await admin
      .from("guide_places")
      .select("id,name,district,address,plan_tier,is_featured")
      .in("id", placeIds);
    for (const p of places ?? []) {
      placeMap.set(p.id, {
        id: p.id,
        name: p.name,
        district: p.district || "全港",
        address: p.address || "",
        plan_tier: (p.plan_tier || "free") as "free" | "pro" | "featured",
        is_featured: Boolean(p.is_featured),
      });
    }
  }

  const items: MerchantCouponRow[] = activeCoupons
    .map((c) => {
      const place = placeMap.get(c.place_id) ?? null;
      const isPromoted =
        place?.plan_tier === "featured" || place?.plan_tier === "pro" || Boolean(place?.is_featured);
      return {
        ...(c as MerchantCouponRow),
        place,
        isPromoted,
      };
    })
    .filter((item) => showQa || !isQaTestRecord(item.title, item.description, item.place?.name));

  // Featured -> Pro -> Free; newest first within same tier
  items.sort((a, b) => {
    const w = (x: MerchantCouponRow) =>
      x.place?.plan_tier === "featured" || x.place?.is_featured
        ? 3
        : x.place?.plan_tier === "pro"
          ? 2
          : 1;
    const diff = w(b) - w(a);
    if (diff !== 0) return diff;
    return Date.parse(b.created_at) - Date.parse(a.created_at);
  });

  return NextResponse.json({ ok: true, migrationPending: false, items });
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "無效請求" }, { status: 400 });

  const placeId = String(body.place_id ?? "").trim();
  if (!placeId) return NextResponse.json({ error: "缺少 place_id" }, { status: 400 });

  const auth = await authorizeMerchantPlace(placeId);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const title = String(body.title ?? "").trim();
  const discount_label = String(body.discount_label ?? "").trim();
  if (!title) return NextResponse.json({ error: "請填寫優惠券標題" }, { status: 400 });
  if (!discount_label) return NextResponse.json({ error: "請填寫優惠內容（如：減 HK$50 / 9折）" }, { status: 400 });

  const quotaRaw = body.total_quota !== undefined && body.total_quota !== "" ? Number(body.total_quota) : null;
  const total_quota = quotaRaw != null && Number.isFinite(quotaRaw) && quotaRaw > 0 ? Math.floor(quotaRaw) : null;
  const expiresRaw = String(body.expires_at ?? "").trim();
  const expires_at = /^\d{4}-\d{2}-\d{2}$/.test(expiresRaw) ? expiresRaw : null;

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("merchant_coupons")
    .insert({
      place_id: placeId,
      merchant_user_id: auth.user.id,
      title,
      discount_label,
      description: String(body.description ?? "").trim() || null,
      terms: String(body.terms ?? "").trim() || null,
      total_quota,
      expires_at,
      is_active: true,
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, item: data as MerchantCouponRow });
}

export async function PATCH(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const id = String(body?.id ?? "").trim();
  const placeId = String(body?.place_id ?? "").trim();
  if (!id || !placeId) return NextResponse.json({ error: "缺少 id 或 place_id" }, { status: 400 });

  const auth = await authorizeMerchantPlace(placeId);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const admin = supabaseAdmin();
  const { error } = await admin
    .from("merchant_coupons")
    .update({ is_active: Boolean(body?.is_active) })
    .eq("id", id)
    .eq("place_id", placeId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
