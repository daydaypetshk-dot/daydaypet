export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { getSignedInUserServer, getUserRoleServer } from "@/lib/auth/role";
import {
  loadFreeSampleClaims,
  loadFreeSampleMetaMap,
  saveFreeSampleClaims,
  type FreeSampleClaim,
} from "@/lib/shop/free-samples";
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

function generateSampleCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "SMP-";
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i += 1) code += chars[bytes[i] % chars.length];
  return code;
}

export async function GET(req: NextRequest) {
  const user = await resolveUser(req);
  if (!user) return NextResponse.json({ error: "請先登入會員" }, { status: 401 });

  const url = new URL(req.url);
  const placeId = String(url.searchParams.get("placeId") || "").trim();
  const [claims, metaMap] = await Promise.all([loadFreeSampleClaims(), loadFreeSampleMetaMap()]);

  if (placeId) {
    const role = await getUserRoleServer(user.id, user.email);
    const { data: place } = await supabaseAdmin()
      .from("guide_places")
      .select("id, merchant_id")
      .eq("id", placeId)
      .maybeSingle();
    if (!place || (role !== "admin" && place.merchant_id !== user.id)) {
      return NextResponse.json({ error: "無權限查看此商戶試食記錄" }, { status: 403 });
    }
    return NextResponse.json(
      { ok: true, claims: claims.filter((c) => c.place_id === placeId), metaMap },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  // Member's own sample claims
  return NextResponse.json(
    { ok: true, claims: claims.filter((c) => c.user_id === user.id) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(req: NextRequest) {
  const user = await resolveUser(req);
  if (!user) return NextResponse.json({ error: "請先登入會員，即可免費領取試食。" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { product_id?: string } | null;
  const productId = String(body?.product_id || "").trim();
  if (!productId) return NextResponse.json({ error: "缺少試食商品編號" }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: prod } = await admin
    .from("merchant_products")
    .select("id, place_id, title, price_hkd, badge_text, is_active")
    .eq("id", productId)
    .maybeSingle();

  if (!prod || !prod.is_active) {
    return NextResponse.json({ error: "此免費試食已下架或不存在" }, { status: 404 });
  }

  const [claims, metaMap, placeRes] = await Promise.all([
    loadFreeSampleClaims(),
    loadFreeSampleMetaMap(),
    admin.from("guide_places").select("id, name").eq("id", prod.place_id).maybeSingle(),
  ]);

  // Duplicate check: 1 claim per user per free sample
  const existing = claims.find((c) => c.product_id === productId && c.user_id === user.id);
  const meta = metaMap[productId] ?? { quota: null, expires_at: null };
  const productClaims = claims.filter((c) => c.product_id === productId);
  if (existing) {
    const remaining = meta.quota != null ? Math.max(0, meta.quota - productClaims.length) : null;
    return NextResponse.json({
      ok: true,
      alreadyClaimed: true,
      claim: existing,
      claimedCount: productClaims.length,
      remaining,
      message: "你已領取過此免費試食，以下為你原有領取記錄：",
    });
  }

  // Expiry check
  const todayIso = new Date().toISOString().slice(0, 10);
  if (meta.expires_at && meta.expires_at < todayIso) {
    return NextResponse.json({ error: "此免費試食活動已過期，無法再領取。" }, { status: 400 });
  }

  // Quota check
  if (meta.quota != null && productClaims.length >= meta.quota) {
    return NextResponse.json({ error: "此免費試食名額已滿。" }, { status: 400 });
  }

  const userName =
    String(
      (user.user_metadata as Record<string, unknown> | undefined)?.full_name ||
        (user.user_metadata as Record<string, unknown> | undefined)?.name ||
        user.email?.split("@")[0] ||
        "會員",
    ).trim() || "會員";

  const claim: FreeSampleClaim = {
    id: crypto.randomUUID(),
    product_id: prod.id,
    place_id: prod.place_id,
    product_title: prod.title,
    place_name: placeRes.data?.name || "合作商戶",
    user_id: user.id,
    user_email: String(user.email || "").toLowerCase(),
    user_name: userName,
    claim_code: generateSampleCode(),
    claimed_at: new Date().toISOString(),
  };

  await saveFreeSampleClaims([claim, ...claims].slice(0, 3000));
  const nextCount = productClaims.length + 1;
  const remaining = meta.quota != null ? Math.max(0, meta.quota - nextCount) : null;

  return NextResponse.json({
    ok: true,
    alreadyClaimed: false,
    claim,
    claimedCount: nextCount,
    remaining,
  });
}
