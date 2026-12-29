import { NextRequest, NextResponse } from "next/server";

import { getDisplayAddress } from "@/lib/pets/display";
import {
  checkIsLikelyAnimalPhoto,
  computeImageEmbeddingFromBuffer,
  computeImageEmbeddingFromUrl,
  decodeVectorB64,
  detectImageMimeFromBytes,
  dotProduct,
  encodeVectorB64,
  extractPetImageUrls,
  getSimilarityTier,
  incrementPhotoMatchStat,
  loadEmbeddingIndex,
  saveEmbeddingIndex,
  type StoredPhotoVector,
} from "@/lib/pets/image-embedding";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 30;

// In-memory per-IP rate limit: max 20 matches per hour per IP
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const ipHits = new Map<string, number[]>();

function getClientIp(req: NextRequest): string {
  const xff = req.headers.get("x-forwarded-for") || "";
  const first = xff.split(",")[0]?.trim();
  if (first) return first;
  const realIp = (req.headers.get("x-real-ip") || "").trim();
  return realIp || "unknown";
}

function checkRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const list = (ipHits.get(ip) || []).filter((ts) => ts > cutoff);
  if (list.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = list[0] || now;
    const retryAfterSec = Math.max(60, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    ipHits.set(ip, list);
    return { allowed: false, retryAfterSec };
  }
  list.push(now);
  ipHits.set(ip, list);
  // Keep map size bounded
  if (ipHits.size > 2000) {
    for (const [k, v] of ipHits.entries()) {
      if (v.every((ts) => ts <= cutoff)) ipHits.delete(k);
    }
  }
  return { allowed: true, retryAfterSec: 0 };
}

function normalizeSpeciesGroup(petType?: string | null): "cat" | "dog" | "bird" | "other" {
  const t = String(petType || "").trim().toLowerCase();
  if (t === "cat" || t.includes("貓") || t.includes("猫")) return "cat";
  if (t === "dog" || t.includes("狗") || t.includes("犬")) return "dog";
  if (t === "bird" || t.includes("鳥") || t.includes("雀") || t.includes("鸚鵡")) return "bird";
  return "other";
}

function isQaTestPet(row: {
  pet_name?: string | null;
  features?: string | null;
  location?: string | null;
}): boolean {
  const combined = `${row.pet_name || ""} ${row.features || ""} ${row.location || ""}`.toLowerCase();
  return (
    combined.includes("qa測試") ||
    combined.includes("qa 測試") ||
    combined.includes("qa個案") ||
    combined.includes("qa 個案") ||
    /\bqa\b/.test(combined)
  );
}

function toPublicImageUrl(rawUrl?: string | null): string {
  const clean = String(rawUrl || "").trim();
  if (!clean) return "";
  if (clean.startsWith("/api/image-proxy")) return clean;
  if (clean.includes("supabase.co/storage/v1/object/public/")) return clean;
  if (/^https?:\/\//i.test(clean)) {
    return `/api/image-proxy?url=${encodeURIComponent(clean)}`;
  }
  return clean;
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(ip);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: "呢個小時內嘅相片配對次數已達上限，請稍後再試。",
      },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfterSec) },
      },
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: "請以表格方式上載一張圖片。" }, { status: 400 });
  }

  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "請先選擇或拍攝一張毛孩相片。" }, { status: 400 });
  }
  if (file.size > 8 * 1024 * 1024) {
    return NextResponse.json({ error: "相片檔案太大（上限 8MB），請壓縮或重新拍攝後再試。" }, { status: 400 });
  }

  const rawBuf = Buffer.from(await file.arrayBuffer());
  const detectedMime = detectImageMimeFromBytes(rawBuf);
  if (!detectedMime) {
    return NextResponse.json(
      { error: "只接受有效嘅圖片檔案（JPG 或 PNG），請重新選擇相片。" },
      { status: 400 },
    );
  }

  const directionRaw = String(formData.get("direction") || "found_to_lost").trim();
  const direction: "found_to_lost" | "lost_to_found" =
    directionRaw === "lost_to_found" ? "lost_to_found" : "found_to_lost";

  const speciesFilter = String(formData.get("species") || "all").trim().toLowerCase();
  const districtFilter = String(formData.get("district") || "").trim();
  const dateFilter = String(formData.get("date") || "").trim();

  // Compute embedding for uploaded photo in memory ONLY (photo is never persisted)
  let queryVec: Float32Array;
  try {
    queryVec = await computeImageEmbeddingFromBuffer(rawBuf, detectedMime);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "相片分析暫時未能完成，請稍後再試。";
    return NextResponse.json({ error: msg }, { status: 503 });
  }

  // Record daily usage count (number only, never image)
  await incrementPhotoMatchStat();

  // Reject clearly non-animal photos (e.g., food, documents, landscapes)
  const animalCheck = await checkIsLikelyAnimalPhoto(queryVec);
  if (!animalCheck.isAnimal) {
    return NextResponse.json({
      ok: true,
      direction,
      matches: [],
      notice: "配對結果只係按相片特徵估算，唔代表一定係同一隻毛孩，請逐宗睇清楚相片同特徵再確認。",
    });
  }

  // Query ONLY active (unresolved) approved SOS cases for the target direction
  const targetCaseTypes =
    direction === "found_to_lost" ? ["lost"] : ["found_rescued", "spotted_unrescued"];

  const admin = supabaseAdmin();
  const [{ data: activePets, error: petsErr }, embeddingIndex] = await Promise.all([
    admin
      .from("pets")
      .select(
        "id,pet_name,pet_type,breed,case_type,district,location,manual_address,lost_time,created_at,image_url,timeline,features,status",
      )
      .eq("status", "approved")
      .in("case_type", targetCaseTypes)
      .order("created_at", { ascending: false })
      .limit(400),
    loadEmbeddingIndex(),
  ]);

  if (petsErr) {
    return NextResponse.json({ error: "讀取尋寵個案失敗，請稍後再試。" }, { status: 500 });
  }

  const filterDateMs = dateFilter ? Date.parse(`${dateFilter}T12:00:00+08:00`) : Number.NaN;
  const maxDateDiffMs = 30 * 24 * 60 * 60 * 1000; // ±30 days window when date is provided

  const candidates = (activePets || []).filter((pet) => {
    if (isQaTestPet(pet)) return false;

    if (speciesFilter && speciesFilter !== "all") {
      if (normalizeSpeciesGroup(pet.pet_type) !== speciesFilter) return false;
    }

    if (districtFilter) {
      const dist = String(pet.district || "");
      const addr = `${pet.location || ""} ${pet.manual_address || ""}`;
      const shortDist = districtFilter.replace(/區$/, "");
      if (!dist.includes(shortDist) && !addr.includes(shortDist)) return false;
    }

    if (Number.isFinite(filterDateMs)) {
      const rawTime = pet.lost_time || pet.created_at;
      const petMs = rawTime ? Date.parse(String(rawTime)) : Number.NaN;
      if (Number.isFinite(petMs) && Math.abs(petMs - filterDateMs) > maxDateDiffMs) {
        return false;
      }
    }

    return true;
  });

  // Lazy-fill up to 4 missing embeddings on the fly so newly added cases are never missed
  let indexDirty = false;
  let lazyFilled = 0;

  type ScoredCandidate = {
    id: string;
    pet_name: string;
    pet_type: string;
    breed: string | null;
    case_type: string;
    district: string | null;
    location: string;
    lost_time: string;
    image_url: string;
    tier: "high" | "medium" | "low";
    similarity_label: "特徵好相似" | "有啲相似" | "僅供參考";
    _score: number;
  };

  const scored: ScoredCandidate[] = [];

  for (const pet of candidates) {
    const urls = extractPetImageUrls(pet);
    if (urls.length === 0) continue;

    let vectors: StoredPhotoVector[] = embeddingIndex.pets[pet.id]?.vectors || [];
    if (vectors.length === 0 && lazyFilled < 4) {
      const computed: StoredPhotoVector[] = [];
      for (const u of urls.slice(0, 2)) {
        const v = await computeImageEmbeddingFromUrl(u);
        if (v) computed.push({ url: u, v: encodeVectorB64(v) });
      }
      if (computed.length > 0) {
        vectors = computed;
        embeddingIndex.pets[pet.id] = {
          vectors: computed,
          updated_at: new Date().toISOString(),
        };
        indexDirty = true;
      }
      lazyFilled += 1;
    }

    if (vectors.length === 0) continue;

    // Multi-photo support: score every photo of this case and take the maximum score
    let bestScore = -1;
    for (const item of vectors) {
      const vec = decodeVectorB64(item.v);
      if (!vec) continue;
      const sim = dotProduct(queryVec, vec);
      if (sim > bestScore) bestScore = sim;
    }

    const tierInfo = getSimilarityTier(bestScore);
    if (!tierInfo) continue;

    scored.push({
      id: pet.id,
      pet_name: String(pet.pet_name || "未命名毛孩").trim() || "未命名毛孩",
      pet_type: String(pet.pet_type || "").trim(),
      breed: pet.breed ? String(pet.breed).trim() : null,
      case_type: String(pet.case_type || "lost"),
      district: pet.district ? String(pet.district).trim() : null,
      location: getDisplayAddress(pet.location, pet.manual_address) || String(pet.district || "香港"),
      lost_time: String(pet.lost_time || pet.created_at || ""),
      image_url: toPublicImageUrl(pet.image_url || urls[0]),
      tier: tierInfo.tier,
      similarity_label: tierInfo.label,
      _score: bestScore,
    });
  }

  if (indexDirty) {
    await saveEmbeddingIndex(embeddingIndex).catch(() => {});
  }

  scored.sort((a, b) => b._score - a._score);

  // Strip internal raw score so percentage/numeric similarity is NEVER exposed
  const matches = scored.slice(0, 10).map((item) => ({
    id: item.id,
    pet_name: item.pet_name,
    pet_type: item.pet_type,
    breed: item.breed,
    case_type: item.case_type,
    district: item.district,
    location: item.location,
    lost_time: item.lost_time,
    image_url: item.image_url,
    tier: item.tier,
    similarity_label: item.similarity_label,
  }));

  return NextResponse.json({
    ok: true,
    direction,
    matches,
    notice: "配對結果只係按相片特徵估算，唔代表一定係同一隻毛孩，請逐宗睇清楚相片同特徵再確認。",
  });
}
