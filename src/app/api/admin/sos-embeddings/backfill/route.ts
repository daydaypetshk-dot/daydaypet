import { NextRequest, NextResponse } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  computeImageEmbeddingFromUrl,
  encodeVectorB64,
  extractPetImageUrls,
  getPhotoMatchStats,
  loadEmbeddingIndex,
  saveEmbeddingIndex,
  type StoredPhotoVector,
} from "@/lib/pets/image-embedding";

export const runtime = "nodejs";
export const maxDuration = 60;

async function isAuthorized(req: NextRequest): Promise<boolean> {
  const secret = String(process.env.APIFY_WEBHOOK_SECRET || "").trim();
  const headerSecret = String(req.headers.get("x-webhook-secret") || "").trim();
  if (secret && headerSecret && secret === headerSecret) {
    return true;
  }
  const guard = await assertAdminServer();
  return guard.ok;
}

export async function GET(req: NextRequest) {
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: "需要管理員權限" }, { status: 401 });
  }

  const admin = supabaseAdmin();
  const [{ data: activePets }, index, stats] = await Promise.all([
    admin.from("pets").select("id,image_url,timeline").eq("status", "approved"),
    loadEmbeddingIndex(),
    getPhotoMatchStats(),
  ]);

  const rows = activePets || [];
  let indexedCount = 0;
  let missingCount = 0;
  for (const pet of rows) {
    const urls = extractPetImageUrls(pet);
    if (urls.length === 0) continue;
    const entry = index.pets[pet.id];
    if (entry && entry.vectors.length > 0) {
      indexedCount += 1;
    } else {
      missingCount += 1;
    }
  }

  return NextResponse.json({
    ok: true,
    active_approved_pets: rows.length,
    indexed_pets: indexedCount,
    missing_pets: missingCount,
    recent_errors: index.recent_errors || [],
    stats,
  });
}

export async function POST(req: NextRequest) {
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: "需要管理員權限" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    limit?: number;
    force?: boolean;
  };
  const limit = Math.min(Math.max(Number(body.limit) || 25, 1), 60);
  const force = Boolean(body.force);

  const admin = supabaseAdmin();
  const { data: pets, error } = await admin
    .from("pets")
    .select("id,image_url,timeline")
    .eq("status", "approved")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const index = await loadEmbeddingIndex();
  const activeIds = new Set((pets || []).map((p) => p.id));

  // Prune resolved/deleted pets from index to keep it lean
  let pruned = 0;
  for (const existingId of Object.keys(index.pets)) {
    if (!activeIds.has(existingId)) {
      delete index.pets[existingId];
      pruned += 1;
    }
  }

  let processedPets = 0;
  let computedVectors = 0;
  let failedImages = 0;
  let remainingMissing = 0;

  for (const pet of pets || []) {
    const urls = extractPetImageUrls(pet);
    if (urls.length === 0) continue;

    const existing = force ? [] : index.pets[pet.id]?.vectors || [];
    const existingByUrl = new Map(existing.map((v) => [v.url, v]));
    const needsWork = urls.some((u) => !existingByUrl.has(u));
    if (!needsWork) continue;

    if (processedPets >= limit) {
      remainingMissing += 1;
      continue;
    }

    const nextVectors: StoredPhotoVector[] = [];
    for (const url of urls) {
      const hit = existingByUrl.get(url);
      if (hit && hit.v) {
        nextVectors.push(hit);
        continue;
      }
      const vec = await computeImageEmbeddingFromUrl(url);
      if (vec) {
        nextVectors.push({ url, v: encodeVectorB64(vec) });
        computedVectors += 1;
      } else {
        failedImages += 1;
      }
    }

    if (nextVectors.length > 0) {
      index.pets[pet.id] = {
        vectors: nextVectors,
        updated_at: new Date().toISOString(),
      };
      index.recent_errors = (index.recent_errors || []).filter((e) => e.pet_id !== pet.id);
    } else if (failedImages > 0) {
      const prevErrs = (index.recent_errors || []).filter((e) => e.pet_id !== pet.id);
      index.recent_errors = [
        { pet_id: pet.id, error: "補建索引時無法讀取或計算圖片特徵", failed_at: new Date().toISOString() },
        ...prevErrs,
      ].slice(0, 10);
    }
    processedPets += 1;
  }

  if (processedPets > 0 || pruned > 0) {
    await saveEmbeddingIndex(index);
  }

  return NextResponse.json({
    ok: true,
    total_active_pets: (pets || []).length,
    processed_pets: processedPets,
    computed_vectors: computedVectors,
    failed_images: failedImages,
    pruned_resolved_pets: pruned,
    remaining_missing: remainingMissing,
  });
}
