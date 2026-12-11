export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import { geocodeHongKongServer } from "@/lib/pets/ai-post-parser";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function POST(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const petType = String(body.petType || "狗").trim();
  const caseTypeRaw = String(body.caseType || "lost").trim();
  const caseType =
    caseTypeRaw === "found_rescued" || caseTypeRaw === "spotted_unrescued" ? caseTypeRaw : "lost";
  const location = String(body.location || "").trim();
  const district = String(body.district || "").trim() || null;
  const phone = String(body.phone || "").trim();
  const sourceUrl = String(body.sourceUrl || "").trim();
  const imageUrl = String(body.imageUrl || "").trim();
  const features = String(body.features || "").trim();
  const petName =
    String(body.petName || "").trim() ||
    `${caseType === "found_rescued" ? "拾獲" : caseType === "spotted_unrescued" ? "目擊" : "走失"}${petType}`;
  const status = body.status === "pending" ? "pending" : "approved";

  if (!location && !district) {
    return NextResponse.json({ error: "請填寫走失／發現地點" }, { status: 400 });
  }

  const geo = await geocodeHongKongServer(location || district || "", district);
  const lat = geo?.lat ?? null;
  const lng = geo?.lng ?? null;

  const sourceType =
    caseType === "found_rescued"
      ? "repost_rescued"
      : caseType === "spotted_unrescued"
        ? "repost_sighting"
        : "repost_owner";

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("pets")
    .insert({
      user_id: null,
      pet_name: petName,
      pet_type: petType,
      breed: null,
      location: location || district || "",
      manual_address: lat == null || lng == null ? location || district || null : null,
      district: district || geo?.label || null,
      lost_time: new Date().toISOString(),
      features: features || `${petName}（${location || district || "香港"}）`,
      phone,
      enable_privacy: true,
      image_url: imageUrl,
      source_url: sourceUrl || null,
      source_link: sourceUrl || null,
      source_type: sourceUrl ? sourceType : caseType === "lost" ? "owner_direct" : "rescued_finder",
      case_type: caseType,
      status: lat != null && lng != null ? status : "pending",
      latitude: lat,
      longitude: lng,
      timeline: [],
    })
    .select("id,pet_name,status,latitude,longitude")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    pet: data,
    approximate: Boolean(geo?.approximate),
  });
}
