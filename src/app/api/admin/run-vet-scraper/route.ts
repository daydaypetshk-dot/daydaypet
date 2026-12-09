export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { randomUUID } from "node:crypto";

import { NextResponse, type NextRequest } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import { normalizeDistrict } from "@/lib/pets/district";
import { supabaseAdmin } from "@/lib/supabase/admin";

const GOOGLE_PLACES_TEXT_SEARCH_URL = "https://places.googleapis.com/v1/places:searchText";
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 20;
const MAX_PHOTOS_PER_PLACE = 3;
const GUIDE_PHOTOS_BUCKET = "guide-photos";
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.addressComponents",
  "places.location",
  "places.nationalPhoneNumber",
  "places.internationalPhoneNumber",
  "places.websiteUri",
  "places.googleMapsUri",
  "places.rating",
  "places.userRatingCount",
  "places.regularOpeningHours",
  "places.editorialSummary",
  "places.plusCode",
  "places.photos",
  "places.businessStatus",
].join(",");

/**
 * Geographic bounding boxes (WGS84) for each of the 18 Hong Kong districts.
 * Used as Google Places `locationRestriction.rectangle` so results stay within the chosen district.
 */
const HK_DISTRICT_BOUNDS: Record<
  string,
  { low: { latitude: number; longitude: number }; high: { latitude: number; longitude: number } }
> = {
  中西區: { low: { latitude: 22.266, longitude: 114.115 }, high: { latitude: 22.295, longitude: 114.169 } },
  灣仔區: { low: { latitude: 22.260, longitude: 114.166 }, high: { latitude: 22.288, longitude: 114.198 } },
  東區: { low: { latitude: 22.255, longitude: 114.188 }, high: { latitude: 22.296, longitude: 114.258 } },
  南區: { low: { latitude: 22.200, longitude: 114.120 }, high: { latitude: 22.268, longitude: 114.255 } },
  油尖旺區: { low: { latitude: 22.293, longitude: 114.155 }, high: { latitude: 22.329, longitude: 114.182 } },
  深水埗區: { low: { latitude: 22.323, longitude: 114.132 }, high: { latitude: 22.349, longitude: 114.178 } },
  九龍城區: { low: { latitude: 22.301, longitude: 114.172 }, high: { latitude: 22.345, longitude: 114.212 } },
  黃大仙區: { low: { latitude: 22.330, longitude: 114.182 }, high: { latitude: 22.362, longitude: 114.225 } },
  觀塘區: { low: { latitude: 22.288, longitude: 114.202 }, high: { latitude: 22.337, longitude: 114.248 } },
  荃灣區: { low: { latitude: 22.340, longitude: 114.045 }, high: { latitude: 22.415, longitude: 114.140 } },
  葵青區: { low: { latitude: 22.330, longitude: 114.085 }, high: { latitude: 22.380, longitude: 114.148 } },
  沙田區: { low: { latitude: 22.355, longitude: 114.160 }, high: { latitude: 22.438, longitude: 114.250 } },
  西貢區: { low: { latitude: 22.285, longitude: 114.235 }, high: { latitude: 22.445, longitude: 114.385 } },
  大埔區: { low: { latitude: 22.415, longitude: 114.115 }, high: { latitude: 22.505, longitude: 114.340 } },
  北區: { low: { latitude: 22.475, longitude: 114.075 }, high: { latitude: 22.565, longitude: 114.285 } },
  元朗區: { low: { latitude: 22.405, longitude: 113.975 }, high: { latitude: 22.525, longitude: 114.115 } },
  屯門區: { low: { latitude: 22.355, longitude: 113.900 }, high: { latitude: 22.435, longitude: 114.030 } },
  離島區: { low: { latitude: 22.155, longitude: 113.835 }, high: { latitude: 22.345, longitude: 114.155 } },
};

/**
 * Bilingual Chinese + English neighborhood keywords mapped to official Hong Kong 18 districts.
 */
const DISTRICT_SUBAREA_PATTERNS: Array<[string, string[]]> = [
  [
    "中西區",
    [
      "中西區",
      "central and western",
      "堅尼地城",
      "kennedy town",
      "西營盤",
      "sai ying pun",
      "上環",
      "sheung wan",
      "中環",
      "central,",
      "central ",
      "金鐘",
      "admiralty",
      "半山",
      "mid-levels",
      "mid levels",
      "西環",
      "sai wan",
      "山頂",
      "the peak",
      "石塘咀",
      "shek tong tsui",
    ],
  ],
  [
    "灣仔區",
    [
      "灣仔區",
      "wan chai",
      "wanchai",
      "灣仔",
      "銅鑼灣",
      "causeway bay",
      "跑馬地",
      "happy valley",
      "大坑",
      "tai hang",
      "天后",
      "tin hau",
      "渣甸山",
      "jardine's lookout",
    ],
  ],
  [
    "東區",
    [
      "東區",
      "eastern district",
      "北角",
      "north point",
      "炮台山",
      "fortress hill",
      "鰂魚涌",
      "quarry bay",
      "太古",
      "tai koo",
      "taikoo",
      "西灣河",
      "sai wan ho",
      "筲箕灣",
      "shau kei wan",
      "柴灣",
      "chai wan",
      "小西灣",
      "siu sai wan",
      "杏花邨",
      "heng fa chuen",
    ],
  ],
  [
    "南區",
    [
      "南區",
      "southern district",
      "香港仔",
      "aberdeen",
      "鴨脷洲",
      "ap lei chau",
      "黃竹坑",
      "wong chuk hang",
      "薄扶林",
      "pok fu lam",
      "赤柱",
      "stanley",
      "淺水灣",
      "repulse bay",
      "海怡",
      "south horizons",
      "石澳",
      "shek o",
    ],
  ],
  [
    "油尖旺區",
    [
      "油尖旺",
      "yau tsim mong",
      "旺角",
      "mong kok",
      "mongkok",
      "太子",
      "prince edward",
      "大角咀",
      "tai kok tsui",
      "尖沙咀",
      "tsim sha tsui",
      "佐敦",
      "jordan",
      "油麻地",
      "yau ma tei",
      "奧運",
      "olympic",
      "柯士甸",
      "austin",
      "西九龍",
    ],
  ],
  [
    "深水埗區",
    [
      "深水埗",
      "sham shui po",
      "長沙灣",
      "cheung sha wan",
      "荔枝角",
      "lai chi kok",
      "美孚",
      "mei foo",
      "石硤尾",
      "shek kip mei",
      "南昌",
      "nam cheong",
      "又一村",
    ],
  ],
  [
    "九龍城區",
    [
      "九龍城",
      "kowloon city",
      "紅磡",
      "hung hom",
      "土瓜灣",
      "to kwa wan",
      "何文田",
      "ho man tin",
      "九龍塘",
      "kowloon tong",
      "啟德",
      "kai tak",
      "黃埔",
      "whampoa",
      "馬頭圍",
      "馬頭角",
    ],
  ],
  [
    "黃大仙區",
    [
      "黃大仙",
      "wong tai sin",
      "鑽石山",
      "diamond hill",
      "慈雲山",
      "tsz wan shan",
      "新蒲崗",
      "san po kong",
      "樂富",
      "lok fu",
      "彩虹",
      "choi hung",
      "牛池灣",
      "ngau chi wan",
    ],
  ],
  [
    "觀塘區",
    [
      "觀塘",
      "kwun tong",
      "九龍灣",
      "kowloon bay",
      "牛頭角",
      "ngau tau kok",
      "藍田",
      "lam tin",
      "油塘",
      "yau tong",
      "秀茂坪",
      "sau mau ping",
      "茶果嶺",
    ],
  ],
  [
    "荃灣區",
    [
      "荃灣",
      "tsuen wan",
      "深井",
      "sham tseng",
      "青龍頭",
      "馬灣",
      "ma wan",
      "梨木樹",
    ],
  ],
  [
    "葵青區",
    [
      "葵青",
      "kwai tsing",
      "葵涌",
      "kwai chung",
      "葵芳",
      "kwai fong",
      "葵興",
      "kwai hing",
      "青衣",
      "tsing yi",
      "荔景",
      "lai king",
    ],
  ],
  [
    "沙田區",
    [
      "沙田",
      "sha tin",
      "shatin",
      "大圍",
      "tai wai",
      "馬鞍山",
      "ma on shan",
      "火炭",
      "fo tan",
      "石門",
      "shek mun",
      "烏溪沙",
      "wu kai sha",
      "第一城",
    ],
  ],
  [
    "西貢區",
    [
      "西貢",
      "sai kung",
      "將軍澳",
      "tseung kwan o",
      "坑口",
      "hang hau",
      "寶琳",
      "po lam",
      "調景嶺",
      "tiu keng leng",
      "日出康城",
      "lohas park",
      "清水灣",
      "clear water bay",
    ],
  ],
  [
    "大埔區",
    [
      "大埔",
      "tai po",
      "太和",
      "tai wo",
      "大尾篤",
      "白石角",
      "pak shek kok",
    ],
  ],
  [
    "北區",
    [
      "北區",
      "north district",
      "上水",
      "sheung shui",
      "粉嶺",
      "fanling",
      "沙頭角",
      "打鼓嶺",
    ],
  ],
  [
    "元朗區",
    [
      "元朗",
      "yuen long",
      "天水圍",
      "tin shui wai",
      "錦田",
      "kam tin",
      "錦上路",
      "洪水橋",
      "hung shui kiu",
      "流浮山",
      "八鄉",
    ],
  ],
  [
    "屯門區",
    [
      "屯門",
      "tuen mun",
      "兆康",
      "黃金海岸",
      "藍地",
      "蝴蝶灣",
    ],
  ],
  [
    "離島區",
    [
      "離島",
      "islands district",
      "東涌",
      "tung chung",
      "大嶼山",
      "lantau",
      "梅窩",
      "mui wo",
      "長洲",
      "cheung chau",
      "南丫島",
      "lamma",
      "坪洲",
      "peng chau",
      "愉景灣",
      "discovery bay",
      "大澳",
      "tai o",
    ],
  ],
];

type ImportBody = {
  district?: string;
  keyword?: string;
  category_id?: string;
  subcategory_id?: string;
  limit?: number;
};

type GoogleAddressComponent = {
  longText?: string;
  shortText?: string;
  types?: string[];
};

type GooglePlacePhoto = {
  name?: string;
  widthPx?: number;
  heightPx?: number;
};

type GooglePlaceItem = {
  id?: string;
  displayName?: { text?: string; languageCode?: string };
  formattedAddress?: string;
  addressComponents?: GoogleAddressComponent[];
  location?: { latitude?: number; longitude?: number };
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  websiteUri?: string;
  googleMapsUri?: string;
  rating?: number;
  userRatingCount?: number;
  regularOpeningHours?: { weekdayDescriptions?: string[] };
  editorialSummary?: { text?: string };
  plusCode?: { globalCode?: string; compoundCode?: string };
  photos?: GooglePlacePhoto[];
  businessStatus?: string;
};

async function fetchAndStoreGooglePlacePhotos(
  photos: GooglePlacePhoto[] | undefined,
  placeId: string,
  apiKey: string,
): Promise<string[]> {
  if (!Array.isArray(photos) || photos.length === 0) return [];

  const admin = supabaseAdmin();
  const safePlaceId = placeId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40) || "place";
  const selected = photos
    .map((p) => sanitizeText(p?.name))
    .filter((name) => name.startsWith("places/") && name.includes("/photos/"))
    .slice(0, MAX_PHOTOS_PER_PLACE);

  const uploadedUrls = await Promise.all(
    selected.map(async (photoName, index) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8_000);
      try {
        const mediaUrl = `https://places.googleapis.com/v1/${photoName}/media?maxWidthPx=1200&key=${encodeURIComponent(apiKey)}`;
        const res = await fetch(mediaUrl, {
          cache: "no-store",
          redirect: "follow",
          signal: controller.signal,
        });
        if (!res.ok) return null;

        const rawType = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
        const mimeType = ALLOWED_IMAGE_TYPES.has(rawType) ? rawType : "image/jpeg";
        const buffer = Buffer.from(await res.arrayBuffer());
        if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) return null;

        const ext = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
        const storagePath = `google-places/${safePlaceId}/${index + 1}-${randomUUID()}.${ext}`;
        const { error: uploadError } = await admin.storage.from(GUIDE_PHOTOS_BUCKET).upload(storagePath, buffer, {
          cacheControl: "31536000",
          upsert: false,
          contentType: mimeType,
        });
        if (uploadError) return null;

        const { data } = admin.storage.from(GUIDE_PHOTOS_BUCKET).getPublicUrl(storagePath);
        return data.publicUrl || null;
      } catch {
        return null;
      } finally {
        clearTimeout(timeout);
      }
    }),
  );

  return uploadedUrls.filter((u): u is string => Boolean(u));
}

function sanitizeText(value: unknown) {
  return String(value ?? "").trim();
}

function normalizeLimit(value: unknown) {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_LIMIT;
  return Math.max(1, Math.min(MAX_LIMIT, Math.floor(num)));
}

function isInsideHongKong(lat: number, lng: number) {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= 22.13 && lat <= 22.58 && lng >= 113.8 && lng <= 114.45;
}

function detectDistrictFromPlace(
  address: string,
  components?: GoogleAddressComponent[],
): string | null {
  const componentTexts = Array.isArray(components)
    ? components.flatMap((c) => [c.longText || "", c.shortText || ""]).filter(Boolean)
    : [];

  for (const text of componentTexts) {
    const exact = normalizeDistrict(text);
    if (exact && exact !== "全港") return exact;
  }

  const combinedLower = `${componentTexts.join(" ")} ${address}`.toLowerCase();
  for (const [districtName, keywords] of DISTRICT_SUBAREA_PATTERNS) {
    if (keywords.some((kw) => combinedLower.includes(kw))) {
      return districtName;
    }
  }

  return null;
}

function detect24hEmergency(name: string, openingHours: string | null, keyword: string) {
  const combined = `${name} ${openingHours || ""} ${keyword}`.toLowerCase();
  return (
    combined.includes("24 小時") ||
    combined.includes("24小時") ||
    combined.includes("24 hours") ||
    combined.includes("24-hour") ||
    combined.includes("急診") ||
    combined.includes("emergency")
  );
}

async function resolveTaxonomy(
  requestedCategoryId: string,
  requestedSubcategoryId: string,
): Promise<{ categoryId: string; subcategoryId: string } | null> {
  const admin = supabaseAdmin();

  if (requestedCategoryId && requestedSubcategoryId) {
    return { categoryId: requestedCategoryId, subcategoryId: requestedSubcategoryId };
  }

  if (requestedCategoryId) {
    const { data: sub } = await admin
      .from("guide_subcategories")
      .select("id")
      .eq("category_id", requestedCategoryId)
      .order("sort_order", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (sub?.id) {
      return { categoryId: requestedCategoryId, subcategoryId: sub.id };
    }
  }

  const { data: vetCat } = await admin
    .from("guide_categories")
    .select("id")
    .ilike("name", "%獸醫%")
    .limit(1)
    .maybeSingle();

  const categoryId = vetCat?.id;
  if (!categoryId) return null;

  const { data: sub } = await admin
    .from("guide_subcategories")
    .select("id")
    .eq("category_id", categoryId)
    .order("sort_order", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!sub?.id) return null;
  return { categoryId, subcategoryId: sub.id };
}

export async function POST(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const apiKey = String(process.env.GOOGLE_PLACES_API_KEY || process.env.GOOGLE_MAPS_API_KEY || "").trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "尚未設定 GOOGLE_PLACES_API_KEY 或 GOOGLE_MAPS_API_KEY。請在 Google Cloud Console 啟用「Places API (New)」並將 API Key 加入環境變數。",
      },
      { status: 500 },
    );
  }

  let body: ImportBody;
  try {
    body = (await req.json()) as ImportBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const district = sanitizeText(body.district);
  const keyword = sanitizeText(body.keyword);
  const limit = normalizeLimit(body.limit);

  if (!district) return NextResponse.json({ error: "請選擇香港地區" }, { status: 400 });
  if (!keyword) return NextResponse.json({ error: "請選擇或輸入搜尋關鍵字" }, { status: 400 });

  const taxonomy = await resolveTaxonomy(
    sanitizeText(body.category_id),
    sanitizeText(body.subcategory_id),
  );
  if (!taxonomy) {
    return NextResponse.json({ error: "找不到對應的指南分類或子分類，請先在「指南分類管理」建立。" }, { status: 400 });
  }

  const textQuery = `香港 ${district} ${keyword}`.trim();
  const bounds = HK_DISTRICT_BOUNDS[district];

  const requestPayload: Record<string, unknown> = {
    textQuery,
    languageCode: "zh-HK",
    regionCode: "HK",
    maxResultCount: limit,
  };
  if (bounds) {
    requestPayload.locationRestriction = { rectangle: bounds };
  }

  let places: GooglePlaceItem[] = [];
  try {
    const googleRes = await fetch(GOOGLE_PLACES_TEXT_SEARCH_URL, {
      method: "POST",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": FIELD_MASK,
      },
      body: JSON.stringify(requestPayload),
    });

    const json = (await googleRes.json().catch(() => null)) as
      | { places?: GooglePlaceItem[]; error?: { message?: string; status?: string } }
      | null;

    if (!googleRes.ok) {
      const msg = json?.error?.message || `Google Places API 錯誤 (HTTP ${googleRes.status})`;
      return NextResponse.json({ error: msg }, { status: 502 });
    }

    places = Array.isArray(json?.places) ? json.places : [];
  } catch (error) {
    const msg = error instanceof Error ? error.message : "無法連線至 Google Places API";
    return NextResponse.json({ error: msg }, { status: 502 });
  }

  const failures: Array<Record<string, unknown>> = [];
  const languageWarnings: Array<Record<string, unknown>> = [];
  const rowsToUpsert: Array<Record<string, unknown>> = [];

  for (const place of places) {
    const name = sanitizeText(place.displayName?.text);
    const address = sanitizeText(place.formattedAddress);
    const lat = Number(place.location?.latitude);
    const lng = Number(place.location?.longitude);

    if (place.businessStatus === "CLOSED_PERMANENTLY") {
      failures.push({ name: name || "(unnamed)", reason: "permanently_closed" });
      continue;
    }

    if (!name || !address || !isInsideHongKong(lat, lng)) {
      failures.push({ name: name || "(unnamed)", address, reason: "invalid_location_or_fields" });
      continue;
    }

    const detectedDistrict = detectDistrictFromPlace(address, place.addressComponents);
    if (detectedDistrict && detectedDistrict !== district) {
      failures.push({
        name,
        address,
        reason: "other_district",
        detectedDistrict,
        expectedDistrict: district,
      });
      continue;
    }

    if (!/[\u4e00-\u9fff]/.test(name)) {
      languageWarnings.push({ name, address, note: "名稱不含中文字，建議審核時確認" });
    }

    const finalDistrict = detectedDistrict || district;
    const openingHours =
      Array.isArray(place.regularOpeningHours?.weekdayDescriptions) &&
      place.regularOpeningHours.weekdayDescriptions.length > 0
        ? place.regularOpeningHours.weekdayDescriptions.join(" | ")
        : null;
    const plusCode = sanitizeText(place.plusCode?.globalCode || place.plusCode?.compoundCode) || null;
    const phone = sanitizeText(place.nationalPhoneNumber || place.internationalPhoneNumber);
    const website = sanitizeText(place.websiteUri);
    const googleMapsUrl = sanitizeText(place.googleMapsUri);
    const is24hEmergency = detect24hEmergency(name, openingHours, keyword);

    const googlePlaceId = sanitizeText(place.id);
    const storedPhotoUrls = await fetchAndStoreGooglePlacePhotos(place.photos, googlePlaceId, apiKey);

    rowsToUpsert.push({
      category_id: taxonomy.categoryId,
      subcategory_id: taxonomy.subcategoryId,
      subcategory_ids: [taxonomy.subcategoryId],
      name,
      district: finalDistrict,
      address,
      opening_hours: openingHours,
      plus_code: plusCode,
      latitude: lat,
      longitude: lng,
      image_url: storedPhotoUrls[0] ?? null,
      image_urls: storedPhotoUrls,
      facility_tag_ids: [],
      has_grass: false,
      has_wash_station: false,
      has_fencing: false,
      has_parking: false,
      source: "google_places_api",
      status: "pending",
      metadata: {
        google_place_id: googlePlaceId,
        google_maps_url: googleMapsUrl,
        rating: typeof place.rating === "number" && Number.isFinite(place.rating) ? place.rating : null,
        review_count:
          typeof place.userRatingCount === "number" && Number.isFinite(place.userRatingCount)
            ? place.userRatingCount
            : null,
        phone,
        website,
        raw_query: textQuery,
        is_24h_emergency: is24hEmergency,
        specialist_services: [],
        booking_url: "",
        pet_types_supported: [],
        editorial_summary: sanitizeText(place.editorialSummary?.text),
      },
    });
  }

  let imported = 0;
  let importedRows: Array<Record<string, unknown>> = [];

  if (rowsToUpsert.length > 0) {
    const admin = supabaseAdmin();
    const { data, error } = await admin
      .from("staged_places")
      .upsert(rowsToUpsert, { onConflict: "name,address" })
      .select("id,name,district,address");
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    importedRows = (data ?? []) as Array<Record<string, unknown>>;
    imported = importedRows.length;
  }

  return NextResponse.json({
    ok: true,
    imported,
    validPlaces: rowsToUpsert.length,
    candidates: places.length,
    district,
    keyword,
    query: textQuery,
    mode: "google_places_api",
    queryAttempts: [{ query: textQuery, candidates: places.length }],
    failures,
    languageWarnings,
    importedRows,
  });
}
