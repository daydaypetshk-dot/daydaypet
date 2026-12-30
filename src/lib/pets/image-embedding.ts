import { supabaseAdmin } from "@/lib/supabase/admin";

export const EMBEDDING_MODEL = "gemini-embedding-2-preview";
export const EMBEDDING_DIM = 768;
export const EMBEDDING_SETTINGS_KEY = "sos_photo_embeddings_v1";
export const MATCH_STATS_SETTINGS_KEY = "sos_photo_match_stats_v1";

// Three-tier similarity thresholds (calibrated for gemini-embedding-2-preview image-to-image cosine similarity)
// Raised minimum floor to 0.77 so clearly different-colored pets are never shown as "僅供參考"
export const SIMILARITY_THRESHOLD_HIGH = 0.87;
export const SIMILARITY_THRESHOLD_MEDIUM = 0.82;
export const SIMILARITY_THRESHOLD_MIN = 0.77;

export type MatchSimilarityTier = "high" | "medium" | "low";

export function getSimilarityTier(score: number): {
  tier: MatchSimilarityTier;
  label: "特徵好相似" | "有啲相似" | "僅供參考";
} | null {
  if (!Number.isFinite(score) || score < SIMILARITY_THRESHOLD_MIN) return null;
  if (score >= SIMILARITY_THRESHOLD_HIGH) {
    return { tier: "high", label: "特徵好相似" };
  }
  if (score >= SIMILARITY_THRESHOLD_MEDIUM) {
    return { tier: "medium", label: "有啲相似" };
  }
  return { tier: "low", label: "僅供參考" };
}

export type StoredPhotoVector = {
  url: string;
  v: string; // base64-encoded Float32Array (768 dims, L2-normalized)
};

export type StoredPetEmbeddingEntry = {
  vectors: StoredPhotoVector[];
  updated_at: string;
};

export type StoredEmbeddingError = {
  pet_id: string;
  error: string;
  failed_at: string;
};

export type StoredEmbeddingIndex = {
  version: 1;
  model: string;
  dim: number;
  updated_at: string;
  pets: Record<string, StoredPetEmbeddingEntry>;
  recent_errors?: StoredEmbeddingError[];
};

export type PhotoMatchStats = {
  daily: Record<string, number>;
  total: number;
};

export function normalizeVector(values: number[]): Float32Array {
  const arr = new Float32Array(values.length);
  let normSq = 0;
  for (let i = 0; i < values.length; i += 1) {
    const v = Number(values[i]) || 0;
    arr[i] = v;
    normSq += v * v;
  }
  const norm = Math.sqrt(normSq);
  if (norm > 0) {
    for (let i = 0; i < arr.length; i += 1) {
      arr[i] /= norm;
    }
  }
  return arr;
}

export function encodeVectorB64(vec: Float32Array): string {
  return Buffer.from(vec.buffer, vec.byteOffset, vec.byteLength).toString("base64");
}

export function decodeVectorB64(b64: string): Float32Array | null {
  try {
    const buf = Buffer.from(b64, "base64");
    if (buf.byteLength === 0 || buf.byteLength % 4 !== 0) return null;
    return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  } catch {
    return null;
  }
}

export function dotProduct(a: Float32Array, b: Float32Array): number {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i += 1) {
    sum += a[i] * b[i];
  }
  return sum;
}

function getGeminiApiKey(): string {
  return String(process.env.GEMINI_API_KEY || "").trim();
}

export async function computeImageEmbeddingFromBuffer(
  buffer: Buffer,
  mimeType: string,
): Promise<Float32Array> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error("未設定 GEMINI_API_KEY，暫時無法計算相片特徵向量。");
  }
  const safeMime =
    mimeType === "image/png" || mimeType === "image/webp" ? mimeType : "image/jpeg";
  const b64 = buffer.toString("base64");

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:embedContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: `models/${EMBEDDING_MODEL}`,
      content: {
        parts: [
          {
            inline_data: {
              mime_type: safeMime,
              data: b64,
            },
          },
        ],
      },
      outputDimensionality: EMBEDDING_DIM,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`圖片向量服務暫時異常（${res.status}）${errText ? `: ${errText.slice(0, 180)}` : ""}`);
  }

  const json = (await res.json()) as { embedding?: { values?: number[] } };
  const values = json?.embedding?.values;
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error("圖片向量服務未回傳有效特徵資料");
  }
  return normalizeVector(values);
}

export async function computeTextEmbedding(text: string): Promise<Float32Array> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error("未設定 GEMINI_API_KEY");
  }
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:embedContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: `models/${EMBEDDING_MODEL}`,
      content: {
        parts: [{ text }],
      },
      outputDimensionality: EMBEDDING_DIM,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`文字向量服務暫時異常（${res.status}）${errText ? `: ${errText.slice(0, 120)}` : ""}`);
  }

  const json = (await res.json()) as { embedding?: { values?: number[] } };
  const values = json?.embedding?.values;
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error("文字向量服務未回傳有效特徵資料");
  }
  return normalizeVector(values);
}

// Cached multi-anchor zero-shot embeddings to reject clearly non-animal photos (e.g. food, buildings, documents)
const PET_ANCHOR_TEXTS = [
  "a photo of a dog or puppy",
  "a photo of a cat or kitten",
  "a photo of a parrot or pet bird",
  "a photo of a rabbit, hamster, chinchilla, or guinea pig",
  "a photo of a turtle, tortoise, lizard, or pet reptile",
];

const NON_PET_ANCHOR_TEXTS = [
  "a photo of food, meal, burger, noodles, rice, dessert, or restaurant dish",
  "a photo of a drink, coffee, tea, or beverage",
  "a photo of a building, street, interior room, or landscape without animals",
  "a photo of a document, receipt, text screenshot, or logo",
  "a photo of an inanimate object, car, furniture, or clothing without animals",
];

let cachedAnchors: { pets: Float32Array[]; nonPets: Float32Array[] } | null = null;

export async function checkIsLikelyAnimalPhoto(
  imageVec: Float32Array,
): Promise<{ isAnimal: boolean; petScore: number; nonPetScore: number }> {
  try {
    if (!cachedAnchors) {
      const [pets, nonPets] = await Promise.all([
        Promise.all(PET_ANCHOR_TEXTS.map((t) => computeTextEmbedding(t))),
        Promise.all(NON_PET_ANCHOR_TEXTS.map((t) => computeTextEmbedding(t))),
      ]);
      cachedAnchors = { pets, nonPets };
    }
    const petScore = Math.max(...cachedAnchors.pets.map((v) => dotProduct(imageVec, v)));
    const nonPetScore = Math.max(...cachedAnchors.nonPets.map((v) => dotProduct(imageVec, v)));
    // Must match at least one animal category more strongly than any non-animal category
    const isAnimal = petScore > nonPetScore + 0.015;
    return { isAnimal, petScore, nonPetScore };
  } catch {
    // If anchor check fails, rely on strict image-to-image similarity threshold
    return { isAnimal: true, petScore: 0, nonPetScore: 0 };
  }
}

export async function computeImageEmbeddingFromUrl(imageUrl: string): Promise<Float32Array | null> {
  const clean = String(imageUrl || "").trim();
  if (!clean || !/^https?:\/\//i.test(clean)) return null;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(clean, {
      signal: controller.signal,
      headers: {
        "User-Agent": "DayDayPet-ImageMatcher/1.0",
        Accept: "image/*,*/*;q=0.8",
      },
    });
    if (!res.ok) return null;
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    const arrBuf = await res.arrayBuffer();
    if (arrBuf.byteLength < 256 || arrBuf.byteLength > 10 * 1024 * 1024) return null;
    const buf = Buffer.from(arrBuf);
    const mime = detectImageMimeFromBytes(buf) || (ct.startsWith("image/") ? ct.split(";")[0] : null);
    if (!mime) return null;
    return await computeImageEmbeddingFromBuffer(buf, mime);
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

export function detectImageMimeFromBytes(buf: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (!buf || buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }
  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export function extractPetImageUrls(pet: {
  image_url?: string | null;
  timeline?: unknown;
}): string[] {
  const urls: string[] = [];
  const pushUrl = (raw: unknown) => {
    const clean = String(raw || "").trim();
    if (!clean || !/^https?:\/\//i.test(clean)) return;
    if (!urls.includes(clean)) urls.push(clean);
  };
  pushUrl(pet.image_url);
  if (Array.isArray(pet.timeline)) {
    for (const item of pet.timeline) {
      if (item && typeof item === "object") {
        const rec = item as Record<string, unknown>;
        pushUrl(rec.image_url);
        pushUrl(rec.photo_url);
      }
    }
  }
  return urls.slice(0, 6);
}

export async function loadEmbeddingIndex(): Promise<StoredEmbeddingIndex> {
  const empty: StoredEmbeddingIndex = {
    version: 1,
    model: EMBEDDING_MODEL,
    dim: EMBEDDING_DIM,
    updated_at: new Date().toISOString(),
    pets: {},
  };
  try {
    const admin = supabaseAdmin();
    const { data, error } = await admin
      .from("system_settings")
      .select("value")
      .eq("key", EMBEDDING_SETTINGS_KEY)
      .maybeSingle();
    if (error || !data?.value) return empty;
    const parsed =
      typeof data.value === "string" ? JSON.parse(data.value) : (data.value as Record<string, unknown>);
    if (
      parsed &&
      typeof parsed === "object" &&
      parsed.model === EMBEDDING_MODEL &&
      parsed.pets &&
      typeof parsed.pets === "object"
    ) {
      return {
        version: 1,
        model: EMBEDDING_MODEL,
        dim: EMBEDDING_DIM,
        updated_at: String(parsed.updated_at || new Date().toISOString()),
        pets: parsed.pets as Record<string, StoredPetEmbeddingEntry>,
        recent_errors: Array.isArray(parsed.recent_errors)
          ? (parsed.recent_errors as StoredEmbeddingError[]).slice(0, 15)
          : [],
      };
    }
    return empty;
  } catch {
    return empty;
  }
}

export async function saveEmbeddingIndex(index: StoredEmbeddingIndex): Promise<void> {
  const admin = supabaseAdmin();
  const payload: StoredEmbeddingIndex = {
    ...index,
    version: 1,
    model: EMBEDDING_MODEL,
    dim: EMBEDDING_DIM,
    updated_at: new Date().toISOString(),
  };
  const { error } = await admin.from("system_settings").upsert(
    {
      key: EMBEDDING_SETTINGS_KEY,
      value: JSON.stringify(payload),
      description: "Precomputed SOS pet photo embeddings for visual similarity matching",
    },
    { onConflict: "key" },
  );
  if (error) {
    throw new Error(`儲存相片特徵向量索引失敗：${error.message}`);
  }
}

export async function syncPetPhotoEmbeddings(
  petId: string,
  imageUrls: string[],
): Promise<{ ok: boolean; computed: number; error?: string }> {
  const cleanId = String(petId || "").trim();
  const uniqueUrls = Array.from(
    new Set(imageUrls.map((u) => String(u || "").trim()).filter((u) => /^https?:\/\//i.test(u))),
  ).slice(0, 6);
  if (!cleanId || uniqueUrls.length === 0) {
    return { ok: true, computed: 0 };
  }
  if (!getGeminiApiKey()) {
    return { ok: false, computed: 0, error: "未設定 GEMINI_API_KEY" };
  }

  try {
    // 1. Read existing vectors first to skip already-computed URLs
    const initialIndex = await loadEmbeddingIndex();
    const existing = initialIndex.pets[cleanId]?.vectors || [];
    const existingByUrl = new Map(existing.map((item) => [item.url, item]));

    const nextVectors: StoredPhotoVector[] = [];
    let computed = 0;
    let lastFailReason = "";

    for (const url of uniqueUrls) {
      const hit = existingByUrl.get(url);
      if (hit && hit.v) {
        nextVectors.push(hit);
        continue;
      }
      const vec = await computeImageEmbeddingFromUrl(url);
      if (vec) {
        nextVectors.push({ url, v: encodeVectorB64(vec) });
        computed += 1;
      } else {
        lastFailReason = `無法讀取或計算圖片特徵（${url.slice(0, 80)}）`;
      }
    }

    // 2. Re-load latest index right before saving to prevent concurrent lost-update overwrites
    const latestIndex = await loadEmbeddingIndex();
    const prevErrors = (latestIndex.recent_errors || []).filter((e) => e.pet_id !== cleanId);

    if (nextVectors.length > 0) {
      if (computed > 0 || nextVectors.length !== existing.length || (latestIndex.recent_errors || []).some((e) => e.pet_id === cleanId)) {
        latestIndex.pets[cleanId] = {
          vectors: nextVectors,
          updated_at: new Date().toISOString(),
        };
        latestIndex.recent_errors = prevErrors.slice(0, 10);
        await saveEmbeddingIndex(latestIndex);
      }
      return { ok: true, computed };
    }

    const errMsg = lastFailReason || "所有圖片均無法計算特徵向量";
    latestIndex.recent_errors = [
      { pet_id: cleanId, error: errMsg, failed_at: new Date().toISOString() },
      ...prevErrors,
    ].slice(0, 10);
    await saveEmbeddingIndex(latestIndex).catch(() => {});
    return { ok: false, computed: 0, error: errMsg };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    console.error("[image-embedding] syncPetPhotoEmbeddings failed:", cleanId, errMsg);
    try {
      const latestIndex = await loadEmbeddingIndex();
      const prevErrors = (latestIndex.recent_errors || []).filter((e) => e.pet_id !== cleanId);
      latestIndex.recent_errors = [
        { pet_id: cleanId, error: errMsg, failed_at: new Date().toISOString() },
        ...prevErrors,
      ].slice(0, 10);
      await saveEmbeddingIndex(latestIndex);
    } catch {}
    return { ok: false, computed: 0, error: errMsg };
  }
}

function getHkDateKey(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const pick = (t: string) => parts.find((p) => p.type === t)?.value || "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

export async function getPhotoMatchStats(): Promise<PhotoMatchStats> {
  try {
    const admin = supabaseAdmin();
    const { data } = await admin
      .from("system_settings")
      .select("value")
      .eq("key", MATCH_STATS_SETTINGS_KEY)
      .maybeSingle();
    if (!data?.value) return { daily: {}, total: 0 };
    const parsed = typeof data.value === "string" ? JSON.parse(data.value) : data.value;
    const daily =
      parsed && typeof parsed === "object" && parsed.daily && typeof parsed.daily === "object"
        ? (parsed.daily as Record<string, number>)
        : {};
    const total = Number(parsed?.total) || 0;
    return { daily, total };
  } catch {
    return { daily: {}, total: 0 };
  }
}

export async function incrementPhotoMatchStat(): Promise<void> {
  try {
    const stats = await getPhotoMatchStats();
    const todayKey = getHkDateKey();
    stats.daily[todayKey] = (Number(stats.daily[todayKey]) || 0) + 1;
    stats.total = (Number(stats.total) || 0) + 1;

    // Keep last 90 days in daily map to keep record lightweight
    const keys = Object.keys(stats.daily).sort();
    if (keys.length > 90) {
      for (const oldKey of keys.slice(0, keys.length - 90)) {
        delete stats.daily[oldKey];
      }
    }

    const admin = supabaseAdmin();
    await admin.from("system_settings").upsert(
      {
        key: MATCH_STATS_SETTINGS_KEY,
        value: JSON.stringify(stats),
        description: "Daily counter for SOS photo visual matching usage (counts only, no images)",
      },
      { onConflict: "key" },
    );
  } catch (err) {
    console.warn("[image-embedding] incrementPhotoMatchStat failed:", err);
  }
}
