export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { getSignedInUserServer, getUserRoleServer } from "@/lib/auth/role";
import { supabaseAdmin } from "@/lib/supabase/admin";

function generateClaimCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "DDP-";
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i += 1) {
    code += chars[bytes[i] % chars.length];
  }
  return code;
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const couponId = String(body?.coupon_id ?? "").trim();
  if (!couponId) return NextResponse.json({ error: "缺少優惠券 ID" }, { status: 400 });

  const claimant_name = String(body?.claimant_name ?? "").trim() || null;
  const claimant_phone = String(body?.claimant_phone ?? "").trim() || null;

  const admin = supabaseAdmin();
  const { data: coupon } = await admin
    .from("merchant_coupons")
    .select("*")
    .eq("id", couponId)
    .eq("is_active", true)
    .maybeSingle();

  if (!coupon) return NextResponse.json({ error: "此優惠券已下架或不存在" }, { status: 404 });

  const todayIso = new Date().toISOString().slice(0, 10);
  if (coupon.expires_at && String(coupon.expires_at) < todayIso) {
    return NextResponse.json({ error: "此優惠券已過期" }, { status: 400 });
  }
  if (coupon.total_quota != null && coupon.claimed_count >= coupon.total_quota) {
    return NextResponse.json({ error: "此優惠券名額已滿" }, { status: 400 });
  }

  const user = await getSignedInUserServer().catch(() => null);
  const claim_code = generateClaimCode();

  const { data: claim, error } = await admin
    .from("coupon_claims")
    .insert({
      coupon_id: coupon.id,
      place_id: coupon.place_id,
      user_id: user?.id ?? null,
      claimant_name,
      claimant_phone,
      claim_code,
      status: "claimed",
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const nextClaimedCount = (coupon.claimed_count || 0) + 1;
  const reachedQuota = coupon.total_quota != null && nextClaimedCount >= coupon.total_quota;

  await admin
    .from("merchant_coupons")
    .update({
      claimed_count: nextClaimedCount,
      ...(reachedQuota ? { is_active: false } : {}),
    })
    .eq("id", coupon.id);

  return NextResponse.json({ ok: true, claim, autoStopped: reachedQuota });
}

export async function PATCH(req: NextRequest) {
  const user = await getSignedInUserServer();
  if (!user) return NextResponse.json({ error: "請先登入商戶帳號確認優惠碼" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const placeId = String(body?.place_id ?? "").trim();
  const claimCode = String(body?.claim_code ?? "").trim().toUpperCase();
  if (!placeId || !claimCode) {
    return NextResponse.json({ error: "請輸入優惠碼（如 DDP-XXXXXX）" }, { status: 400 });
  }

  const role = await getUserRoleServer(user.id, user.email);
  const admin = supabaseAdmin();

  const { data: place } = await admin
    .from("guide_places")
    .select("id, merchant_id")
    .eq("id", placeId)
    .maybeSingle();
  if (!place || (role !== "admin" && place.merchant_id !== user.id)) {
    return NextResponse.json({ error: "沒有使用此店優惠碼嘅權限" }, { status: 403 });
  }

  const { data: claim } = await admin
    .from("coupon_claims")
    .select("*, merchant_coupons(id, title, redeemed_count)")
    .eq("place_id", placeId)
    .eq("claim_code", claimCode)
    .maybeSingle();

  if (!claim) {
    return NextResponse.json({ error: `找不到優惠碼「${claimCode}」，請確認是否屬於本店優惠券。` }, { status: 404 });
  }
  if (claim.status === "redeemed") {
    const usedAt = claim.redeemed_at ? String(claim.redeemed_at).replace("T", " ").slice(0, 16) : "";
    return NextResponse.json(
      {
        error: usedAt
          ? `❌ 優惠碼「${claimCode}」已於 ${usedAt} 使用過，每張券只可以用一次，唔可以重用。`
          : `❌ 優惠碼「${claimCode}」已使用，每張券只可以用一次，唔可以重用。`,
      },
      { status: 400 },
    );
  }

  // Atomic conditional update: only succeeds if status is still "claimed"
  const { data: updated, error } = await admin
    .from("coupon_claims")
    .update({
      status: "redeemed",
      redeemed_at: new Date().toISOString(),
      redeemed_by: user.id,
    })
    .eq("id", claim.id)
    .eq("status", "claimed")
    .select("*")
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!updated) {
    return NextResponse.json(
      { error: `❌ 優惠碼「${claimCode}」已使用，每張券只可以用一次，唔可以重用。` },
      { status: 400 },
    );
  }

  const couponObj = Array.isArray(claim.merchant_coupons)
    ? claim.merchant_coupons[0]
    : claim.merchant_coupons;
  if (couponObj?.id) {
    await admin
      .from("merchant_coupons")
      .update({ redeemed_count: (couponObj.redeemed_count || 0) + 1 })
      .eq("id", couponObj.id);
  }

  return NextResponse.json({
    ok: true,
    claim: updated,
    couponTitle: couponObj?.title || "優惠券",
  });
}
