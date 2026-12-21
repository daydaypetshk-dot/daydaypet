import { NextResponse } from "next/server";

type PhotonFeature = {
  properties?: Record<string, unknown>;
  geometry?: { coordinates?: unknown };
};

type PhotonGeoJson = {
  features?: PhotonFeature[];
};

type NormalizedGeocodeItem = { label: string; lat: number; lng: number };

const HK_LANDMARK_SHORTCUTS: Array<{ keywords: string[]; label: string; lat: number; lng: number }> = [
  { keywords: ["海港城", "harbour city"], label: "九龍尖沙咀廣東道3-27號 海港城", lat: 22.2950, lng: 114.1688 },
  { keywords: ["k11 musea", "k11"], label: "九龍尖沙咀梳士巴利道18號 K11 MUSEA", lat: 22.2943, lng: 114.1744 },
  { keywords: ["朗豪坊", "langham place"], label: "九龍旺角亞皆老街8號 朗豪坊", lat: 22.3182, lng: 114.1685 },
  { keywords: ["時代廣場", "times square"], label: "香港銅鑼灣勿地臣街1號 時代廣場", lat: 22.2783, lng: 114.1823 },
  { keywords: ["新城市廣場", "new town plaza"], label: "新界沙田沙田正街18號 新城市廣場", lat: 22.3818, lng: 114.1886 },
  { keywords: ["又一城", "festival walk"], label: "九龍九龍塘達之路80號 又一城", lat: 22.3372, lng: 114.1746 },
  { keywords: ["太古城中心", "cityplaza"], label: "香港太古城太古城道18號 太古城中心", lat: 22.2862, lng: 114.2175 },
  { keywords: ["屯門市廣場", "tuen mun town plaza"], label: "新界屯門屯順街1號 屯門市廣場", lat: 22.3929, lng: 113.9767 },
  { keywords: ["yoho mall", "形點"], label: "新界元朗朗日路9號 YOHO MALL 形點", lat: 22.4455, lng: 114.0355 },
  { keywords: ["圓方", "elements"], label: "九龍尖沙咀柯士甸道西1號 圓方 ELEMENTS", lat: 22.3048, lng: 114.1615 },
  { keywords: ["西九文化區", "西九藝術公園"], label: "九龍西九文化區藝術公園", lat: 22.3005, lng: 114.1560 },
  { keywords: ["維多利亞公園", "維園"], label: "香港銅鑼灣興發街1號 維多利亞公園", lat: 22.2824, lng: 114.1889 },
  { keywords: ["九龍公園"], label: "九龍尖沙咀柯士甸道22號 九龍公園", lat: 22.3003, lng: 114.1705 },
  { keywords: ["德福廣場", "telford"], label: "九龍九龍灣偉業街33號 德福廣場", lat: 22.3227, lng: 114.2139 },
  { keywords: ["apm", "創紀之城"], label: "九龍觀塘觀塘道418號 apm", lat: 22.3122, lng: 114.2251 },
  { keywords: ["popcorn", "將軍澳中心"], label: "新界將軍澳唐賢街9號 PopCorn", lat: 22.3077, lng: 114.2598 },
  { keywords: ["南豐紗廠", "the mills"], label: "新界荃灣白田壩街45號 南豐紗廠", lat: 22.3749, lng: 114.1112 },
  { keywords: ["荃新天地", "citywalk"], label: "新界荃灣楊屋道1號 荃新天地", lat: 22.3702, lng: 114.1142 },
];

const HK_AREA_PREFIXES = [
  "尖沙咀", "旺角", "銅鑼灣", "中環", "灣仔", "北角", "太古", "香港仔", "沙田", "大圍",
  "大埔", "屯門", "元朗", "天水圍", "荃灣", "葵芳", "青衣", "觀塘", "九龍灣", "將軍澳",
  "九龍塘", "紅磡", "佐敦", "油麻地", "深水埗", "長沙灣", "荔枝角", "東涌", "上水", "粉嶺",
];

function rankAndFilterGeocodeResults(items: NormalizedGeocodeItem[], rawQuery: string): NormalizedGeocodeItem[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return items.slice(0, 6);

  let coreQuery = q;
  for (const prefix of HK_AREA_PREFIXES) {
    if (coreQuery.startsWith(prefix) && coreQuery.length > prefix.length + 1) {
      coreQuery = coreQuery.slice(prefix.length).trim();
      break;
    }
  }
  const wantsHotel = /酒店|hotel|賓館|旅舍/i.test(q);
  const wantsCarpark = /停車場|carpark|parking/i.test(q);

  const scored = items.map((item) => {
    const label = item.label.toLowerCase();
    let score = 0;
    if (label.includes(q)) score += 120;
    if (coreQuery && label.includes(coreQuery)) score += 90;
    for (const token of q.split(/[\s,，、]+/).filter((t) => t.length >= 2)) {
      if (label.includes(token)) score += 25;
    }
    if (!wantsHotel && /酒店|hotel/i.test(label)) score -= 50;
    if (!wantsCarpark && /停車場|carpark|parking/i.test(label)) score -= 35;
    return { item, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const deduped: NormalizedGeocodeItem[] = [];
  for (const { item } of scored) {
    const key = `${item.label.toLowerCase()}_${item.lat.toFixed(4)}_${item.lng.toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
    if (deduped.length >= 6) break;
  }
  return deduped;
}
type GoogleGeocodeJson = {
  results?: Array<{
    formatted_address?: string;
    geometry?: {
      location?: {
        lat?: number;
        lng?: number;
      };
    };
  }>;
};

function asString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function buildLabel(props: Record<string, unknown>, fallback: string) {
  const name = asString(props.name);
  const street = asString(props.street);
  const district = asString(props.district) || asString(props.city);
  return [name, street, district].filter(Boolean).join(", ") || fallback;
}

function normalizePhotonFeatures(features: PhotonFeature[], q: string): NormalizedGeocodeItem[] {
  const out: NormalizedGeocodeItem[] = [];
  for (const feat of Array.isArray(features) ? features : []) {
    const props = (feat?.properties && typeof feat.properties === "object" ? feat.properties : {}) as Record<
      string,
      unknown
    >;
    const coordsRaw = (feat?.geometry as any)?.coordinates;
    const coords = Array.isArray(coordsRaw) ? coordsRaw : null;
    const lng = coords ? asNumber(coords[0]) : null;
    const lat = coords ? asNumber(coords[1]) : null;
    if (lat == null || lng == null) continue;
    out.push({ label: buildLabel(props, q), lat, lng });
  }
  return out;
}

async function geocodeWithHkAls(query: string): Promise<NormalizedGeocodeItem[]> {
  try {
    const url = `https://www.als.gov.hk/lookup?q=${encodeURIComponent(query)}&n=10`;
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return [];
    const json = (await res.json().catch(() => null)) as {
      SuggestedAddress?: Array<{
        Address?: {
          PremisesAddress?: {
            GeospatialInformation?: { Latitude?: string; Longitude?: string };
            ChiPremisesAddress?: {
              Region?: string;
              ChiDistrict?: { DcDistrict?: string };
              ChiStreet?: { LocationName?: string; StreetName?: string; BuildingNoFrom?: string };
              BuildingName?: string;
            };
          };
        };
      }>;
    } | null;

    const list = Array.isArray(json?.SuggestedAddress) ? json.SuggestedAddress : [];
    const out: NormalizedGeocodeItem[] = [];
    for (const item of list) {
      const premises = item?.Address?.PremisesAddress;
      const geo = premises?.GeospatialInformation;
      const lat = asNumber(geo?.Latitude);
      const lng = asNumber(geo?.Longitude);
      if (lat == null || lng == null) continue;
      if (lat < 22.1 || lat > 22.6 || lng < 113.8 || lng > 114.5) continue;
      const chi = premises?.ChiPremisesAddress;
      const street = chi?.ChiStreet;
      const parts = [
        chi?.Region,
        street?.LocationName,
        street?.StreetName ? `${street.StreetName}${street.BuildingNoFrom ? `${street.BuildingNoFrom}號` : ""}` : "",
        chi?.BuildingName,
      ].filter(Boolean);
      const label = parts.join("") || query;
      out.push({ label, lat, lng });
    }
    return out;
  } catch {
    return [];
  }
}

async function geocodeWithGoogleMaps(query: string) {
  const apiKey = String(process.env.GOOGLE_MAPS_API_KEY ?? "").trim();
  if (!apiKey) return null;

  const params = new URLSearchParams({
    address: query,
    key: apiKey,
    language: "zh-HK",
    region: "hk",
  });

  const response = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`, {
    method: "GET",
    cache: "no-store",
  });

  if (!response.ok) {
    console.error("Google Geocoding API error:", response.status);
    return null;
  }

  const json = (await response.json()) as GoogleGeocodeJson;
  const rows = Array.isArray(json?.results) ? json.results : [];
  const normalized = rows
    .map((row) => {
      const lat = asNumber(row?.geometry?.location?.lat);
      const lng = asNumber(row?.geometry?.location?.lng);
      const label = asString(row?.formatted_address).trim() || query;
      if (lat == null || lng == null) return null;
      return { label, lat, lng } satisfies NormalizedGeocodeItem;
    })
    .filter(Boolean) as NormalizedGeocodeItem[];

  return normalized;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q");
    const latRaw = searchParams.get("lat");
    const lngRaw = searchParams.get("lng");

    if (latRaw && lngRaw && !q) {
      const lat = asNumber(latRaw);
      const lng = asNumber(lngRaw);
      if (lat == null || lng == null) return NextResponse.json([] satisfies NormalizedGeocodeItem[]);

      // 1. Try OpenStreetMap Nominatim (zh-HK) for accurate HK Chinese street/building names
      try {
        const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(
          String(lat),
        )}&lon=${encodeURIComponent(String(lng))}&zoom=18&addressdetails=1&accept-language=zh-HK`;
        const nomRes = await fetch(nomUrl, {
          method: "GET",
          headers: {
            "User-Agent": "DayDayPetHK/1.0 (https://www.daydaypethk.com)",
            "Accept-Language": "zh-HK,zh;q=0.9,en;q=0.8",
          },
          cache: "no-store",
          signal: AbortSignal.timeout(4000),
        });
        if (nomRes.ok) {
          const nomJson = (await nomRes.json().catch(() => null)) as {
            name?: string;
            display_name?: string;
            address?: Record<string, string | undefined>;
          } | null;
          const a = nomJson?.address ?? {};
          const district = a.city_district || a.suburb || a.borough || a.county || a.town || "";
          const road = a.road || a.pedestrian || a.footway || a.neighbourhood || "";
          const house = a.house_number ? `${a.house_number}號` : "";
          const placeName = nomJson?.name || a.building || a.amenity || a.shop || a.leisure || "";
          const parts = [district, road ? `${road}${house}` : "", placeName]
            .map((s) => String(s || "").trim())
            .filter(Boolean);
          const uniqueParts = parts.filter((p, idx) => parts.indexOf(p) === idx);
          const label =
            uniqueParts.join(" ") ||
            String(nomJson?.display_name || "")
              .split(",")
              .slice(0, 3)
              .map((s) => s.trim())
              .filter(Boolean)
              .join(", ");
          if (label) {
            return NextResponse.json([{ label, lat, lng }] satisfies NormalizedGeocodeItem[]);
          }
        }
      } catch {}

      // 2. Fallback to Photon reverse geocoder
      try {
        const photonUrl = `https://photon.komoot.io/reverse?lat=${encodeURIComponent(
          String(lat),
        )}&lon=${encodeURIComponent(String(lng))}&limit=1`;
        const response = await fetch(photonUrl, {
          method: "GET",
          cache: "no-store",
          signal: AbortSignal.timeout(4000),
        });
        if (response.ok) {
          const geojson = (await response.json()) as PhotonGeoJson;
          const features = Array.isArray(geojson?.features) ? geojson.features : [];
          const normalized = normalizePhotonFeatures(features, "");
          if (normalized.length > 0 && normalized[0].label) {
            return NextResponse.json(normalized);
          }
        }
      } catch {}

      // 3. Guaranteed local fallback: nearest Hong Kong 18-district label
      const HK_DISTRICT_CENTERS: Array<[string, number, number]> = [
        ["中西區", 22.2867, 114.1557],
        ["灣仔區", 22.2797, 114.1717],
        ["東區", 22.2841, 114.2241],
        ["南區", 22.2473, 114.1588],
        ["油尖旺區", 22.3116, 114.1707],
        ["深水埗區", 22.3294, 114.1606],
        ["九龍城區", 22.3233, 114.1903],
        ["黃大仙區", 22.3422, 114.196],
        ["觀塘區", 22.3104, 114.2231],
        ["葵青區", 22.3549, 114.1261],
        ["荃灣區", 22.3686, 114.1131],
        ["屯門區", 22.3916, 113.9709],
        ["元朗區", 22.4456, 114.0222],
        ["北區", 22.4947, 114.1381],
        ["大埔區", 22.4508, 114.1642],
        ["沙田區", 22.3757, 114.183],
        ["西貢區", 22.3814, 114.2705],
        ["離島區", 22.2611, 113.9461],
      ];
      let nearest = "香港";
      let bestDist = Infinity;
      for (const [name, dLat, dLng] of HK_DISTRICT_CENTERS) {
        const dist = (lat - dLat) ** 2 + (lng - dLng) ** 2;
        if (dist < bestDist) {
          bestDist = dist;
          nearest = name;
        }
      }
      return NextResponse.json([
        { label: `${nearest}附近（${lat.toFixed(4)}, ${lng.toFixed(4)}）`, lat, lng },
      ] satisfies NormalizedGeocodeItem[]);
    }

    if (!q) {
      return NextResponse.json([] satisfies NormalizedGeocodeItem[]);
    }

    const trimmed = q.trim();
    if (!trimmed) return NextResponse.json([] satisfies NormalizedGeocodeItem[]);

    // 0. Instant match for famous HK landmarks/malls/parks so they aren't buried under attached hotels
    const lowerQ = trimmed.toLowerCase();
    const landmarkMatches: NormalizedGeocodeItem[] = HK_LANDMARK_SHORTCUTS.filter((lm) =>
      lm.keywords.some((kw) => lowerQ.includes(kw)),
    ).map((lm) => ({ label: lm.label, lat: lm.lat, lng: lm.lng }));

    // 1. Official Hong Kong Government ALS Geocoder (100% free, pinpoint accurate for HK Chinese streets/estates)
    const alsResults = await geocodeWithHkAls(trimmed);
    if (landmarkMatches.length > 0 || alsResults.length > 0) {
      return NextResponse.json(rankAndFilterGeocodeResults([...landmarkMatches, ...alsResults], trimmed));
    }

    const googleResults = await geocodeWithGoogleMaps(trimmed).catch((error) => {
      console.error("Google Geocoding backend crash:", error);
      return null;
    });
    if (googleResults && googleResults.length > 0) {
      return NextResponse.json(rankAndFilterGeocodeResults(googleResults, trimmed));
    }

    const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(
      trimmed,
    )}&bbox=113.8,22.1,114.4,22.6&limit=8`;

    const response = await fetch(photonUrl, { method: "GET", cache: "no-store" });

    if (!response.ok) {
      console.error("Photon API error:", response.status);
      return NextResponse.json([] satisfies NormalizedGeocodeItem[]);
    }

    const geojson = (await response.json()) as PhotonGeoJson;
    const features = Array.isArray(geojson?.features) ? geojson.features : [];
    const normalizedData = normalizePhotonFeatures(features, trimmed);

    return NextResponse.json(rankAndFilterGeocodeResults(normalizedData, trimmed));
  } catch (error) {
    console.error("Geocoding backend crash:", error);
    return NextResponse.json([] satisfies NormalizedGeocodeItem[]);
  }
}
