export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import { supabaseAdmin } from "@/lib/supabase/admin";

const GOOGLE_PLACES_TEXT_SEARCH_URL = "https://places.googleapis.com/v1/places:searchText";
const GUIDE_PHOTOS_BUCKET = "guide-photos";
const MAX_BATCH = 25;
const MAX_PHOTOS_PER_PLACE = 2;

type GooglePlaceSearchItem = {
  id?: string;
  displayName?: { text?: string };
  location?: { latitude?: number; longitude?: number };
  rating?: number;
  userRatingCount?: number;
  photos?: Array<{ name?: string }>;
};

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function ensureGuidePhotosBucket() {
  const admin = supabaseAdmin();
  const { data: buckets } = await admin.storage.listBuckets();
  const exists = (buckets ?? []).some((b) => b.name === GUIDE_PHOTOS_BUCKET);
  if (!exists) {
    await admin.storage.createBucket(GUIDE_PHOTOS_BUCKET, {
      public: true,
      fileSizeLimit: 8 * 1024 * 1024,
      allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
    });
  }
}

async function downloadAndUploadGooglePhotos(
  placeId: string,
  photos: Array<{ name?: string }>,
  apiKey: string,
): Promise<string[]> {
  const admin = supabaseAdmin();
  const validPhotos = photos
    .map((p) => String(p.name || "").trim())
    .filter(Boolean)
    .slice(0, MAX_PHOTOS_PER_PLACE);

  if (validPhotos.length === 0) return [];

  const urls: string[] = [];
  for (let i = 0; i < validPhotos.length; i += 1) {
    const photoName = validPhotos[i];
    const mediaUrl = `https://places.googleapis.com/v1/${photoName}/media?maxWidthPx=1000&key=${encodeURIComponent(apiKey)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(mediaUrl, { redirect: "follow", signal: controller.signal });
      if (!res.ok) continue;
      const contentType = res.headers.get("content-type") || "image/jpeg";
      if (!contentType.startsWith("image/")) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.byteLength < 1024) continue;
      const ext = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : "jpg";
      const storagePath = `enriched/${placeId}/${i + 1}.${ext}`;
      const { error: uploadErr } = await admin.storage
        .from(GUIDE_PHOTOS_BUCKET)
        .upload(storagePath, buf, { contentType, upsert: true });
      if (uploadErr) continue;
      const { data } = admin.storage.from(GUIDE_PHOTOS_BUCKET).getPublicUrl(storagePath);
      if (data.publicUrl) urls.push(data.publicUrl);
    } catch {
      // skip failed photo
    } finally {
      clearTimeout(timer);
    }
  }
  return urls;
}

export async function POST(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const apiKey = String(process.env.GOOGLE_PLACES_API_KEY || process.env.GOOGLE_MAPS_API_KEY || "").trim();
  if (!apiKey) {
    return NextResponse.json({ error: "尚未設定 GOOGLE_PLACES_API_KEY" }, { status: 500 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    categoryId?: string;
    limit?: number;
  };
  const limit = Math.max(1, Math.min(MAX_BATCH, Number(body.limit) || 15));
  const admin = supabaseAdmin();

  let query = admin
    .from("guide_places")
    .select("id, name, district, address, latitude, longitude, image_url, image_urls, metadata")
    .is("image_url", null)
    .order("created_at", { ascending: true })
    .limit(limit);

  if (body.categoryId && String(body.categoryId).trim()) {
    query = query.eq("category_id", String(body.categoryId).trim());
  }

  const { data: rows, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const targets = (rows ?? []).filter(
    (r) => !r.image_url && (!Array.isArray(r.image_urls) || r.image_urls.length === 0),
  );
  if (targets.length === 0) {
    return NextResponse.json({ ok: true, processed: 0, updated: 0, remaining: 0 });
  }

  await ensureGuidePhotosBucket();

  let updated = 0;
  let noPhotoFound = 0;

  for (const place of targets) {
    const lat = Number(place.latitude);
    const lng = Number(place.longitude);
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);

    try {
      const searchBody: Record<string, unknown> = {
        textQuery: `${place.name} ${place.district || ""} 香港`.trim(),
        languageCode: "zh-HK",
        regionCode: "HK",
        pageSize: 3,
      };
      if (hasCoords) {
        searchBody.locationBias = {
          circle: {
            center: { latitude: lat, longitude: lng },
            radius: 500.0,
          },
        };
      }

      const searchRes = await fetch(GOOGLE_PLACES_TEXT_SEARCH_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": apiKey,
          "X-Goog-FieldMask":
            "places.id,places.displayName,places.location,places.rating,places.userRatingCount,places.photos",
        },
        body: JSON.stringify(searchBody),
      });

      if (!searchRes.ok) {
        noPhotoFound += 1;
        continue;
      }

      const json = (await searchRes.json()) as { places?: GooglePlaceSearchItem[] };
      const candidates = json.places ?? [];

      const bestMatch = candidates.find((c) => {
        if (!Array.isArray(c.photos) || c.photos.length === 0) return false;
        if (!hasCoords) return true;
        const cLat = Number(c.location?.latitude);
        const cLng = Number(c.location?.longitude);
        if (!Number.isFinite(cLat) || !Number.isFinite(cLng)) return true;
        return haversineMeters(lat, lng, cLat, cLng) <= 800;
      });

      if (!bestMatch || !bestMatch.photos?.length) {
        noPhotoFound += 1;
        continue;
      }

      const uploadedUrls = await downloadAndUploadGooglePhotos(place.id, bestMatch.photos, apiKey);
      if (uploadedUrls.length === 0) {
        noPhotoFound += 1;
        continue;
      }

      const prevMeta =
        place.metadata && typeof place.metadata === "object" && !Array.isArray(place.metadata)
          ? (place.metadata as Record<string, unknown>)
          : {};
      const nextMeta: Record<string, unknown> = {
        ...prevMeta,
        ...(bestMatch.id && !prevMeta.google_place_id ? { google_place_id: bestMatch.id } : {}),
        ...(typeof bestMatch.rating === "number" && !prevMeta.google_rating
          ? { google_rating: bestMatch.rating }
          : {}),
        ...(typeof bestMatch.userRatingCount === "number" && !prevMeta.google_review_count
          ? { google_review_count: bestMatch.userRatingCount }
          : {}),
      };

      const { error: updateErr } = await admin
        .from("guide_places")
        .update({
          image_url: uploadedUrls[0],
          image_urls: uploadedUrls,
          metadata: nextMeta,
        })
        .eq("id", place.id);

      if (!updateErr) updated += 1;
    } catch {
      noPhotoFound += 1;
    }
  }

  return NextResponse.json({
    ok: true,
    processed: targets.length,
    updated,
    noPhotoFound,
  });
}
