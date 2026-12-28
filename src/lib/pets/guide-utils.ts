export type GuideSubcategoryOption = {
  id: string;
  category_id: string;
  name: string;
  sort_order: number;
};

export type GuideCategoryOption = {
  id: string;
  name: string;
  icon: string;
  sort_order: number;
  subcategories: GuideSubcategoryOption[];
};

export type GuidePlaceMetadata = {
  phone: string;
  website: string;
  rating: number | null;
  reviewCount: number | null;
  googleMapsUrl: string;
  googlePlaceId: string;
  is24hEmergency: boolean;
  specialistServices: string[];
  facilityLabels: string[];
  bookingUrl: string;
  petTypesSupported: string[];
  editorialSummary: string;
  isTemporarilyClosed: boolean;
  temporaryNotice: string;
  temporaryNoticeUntil: string;
  clinicWhatsapp: string;
  nightEmergencyHours: string;
  hospitalizationCare: string;
};

export type GuidePlaceRow = {
  id: string;
  category_id: string;
  subcategory_id: string;
  subcategory_ids: string[];
  name: string;
  district: string;
  address: string;
  opening_hours: string | null;
  plus_code: string | null;
  latitude: number | null;
  longitude: number | null;
  image_url: string | null;
  image_urls: string[];
  facility_tag_ids: string[];
  has_grass: boolean;
  has_wash_station: boolean;
  has_fencing: boolean;
  has_parking: boolean;
  metadata?: unknown;
  merchant_id?: string | null;
  business_status?: "unclaimed" | "claimed";
  plan_tier?: "free" | "pro" | "featured";
  is_featured?: boolean;
  featured_until?: string | null;
  promo_title?: string | null;
  promo_description?: string | null;
};

export function isActiveFeaturedPlace(place: Pick<GuidePlaceRow, "is_featured" | "plan_tier" | "featured_until">): boolean {
  const featuredFlag = place.is_featured === true || place.plan_tier === "featured";
  if (!featuredFlag) return false;
  if (!place.featured_until) return true;
  const expiry = new Date(place.featured_until).getTime();
  return Number.isFinite(expiry) ? expiry > Date.now() : true;
}

export type FacilityTagOption = {
  id: string;
  name: string;
  icon: string;
  legacy_key: string | null;
  sort_order: number;
};

export type GuidePlaceFeatureBadge = {
  key: string;
  label: string;
  className: string;
};

export type LifeGuideItem = GuidePlaceRow & {
  category_name: string;
  category_icon: string;
  subcategory_name: string;
  subcategory_names: string[];
  title: string;
  position: [number, number] | null;
  featureBadges: GuidePlaceFeatureBadge[];
  distance_meters?: number | null;
  parsedMetadata: GuidePlaceMetadata;
};

function sanitizeHttpUrl(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!/^https?:\/\//i.test(raw)) return "";
  try {
    return new URL(raw).toString();
  } catch {
    return "";
  }
}

function normalizeStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return Array.from(new Set(value.map((v) => String(v ?? "").trim()).filter(Boolean)));
  }
  if (typeof value === "string") {
    return Array.from(
      new Set(
        value
          .split(/[,，、|/]/g)
          .map((v) => v.trim())
          .filter(Boolean),
      ),
    );
  }
  return [];
}

/**
 * Normalizes untyped `guide_places.metadata` JSONB into strongly typed fields for UI rendering.
 */
export function parseGuidePlaceMetadata(metadata: unknown): GuidePlaceMetadata {
  const obj = metadata && typeof metadata === "object" && !Array.isArray(metadata)
    ? (metadata as Record<string, unknown>)
    : {};

  const ratingRaw = Number(obj.rating ?? obj.google_rating);
  const rating = Number.isFinite(ratingRaw) && ratingRaw > 0 && ratingRaw <= 5 ? Number(ratingRaw.toFixed(1)) : null;

  const reviewRaw = Number(obj.review_count ?? obj.google_review_count);
  const reviewCount = Number.isFinite(reviewRaw) && reviewRaw > 0 ? Math.floor(reviewRaw) : null;

  const temporaryNoticeUntil = String(obj.temporary_notice_until ?? "").trim();
  const isNoticeExpired = (() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(temporaryNoticeUntil)) return false;
    try {
      const todayHk = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Hong_Kong",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
      return todayHk > temporaryNoticeUntil;
    } catch {
      return false;
    }
  })();

  return {
    phone: String(obj.phone ?? "").trim(),
    website: sanitizeHttpUrl(obj.website),
    rating,
    reviewCount,
    googleMapsUrl: sanitizeHttpUrl(obj.google_maps_url),
    googlePlaceId: String(obj.google_place_id ?? "").trim(),
    is24hEmergency: obj.is_24h_emergency === true,
    specialistServices: normalizeStringList(obj.specialist_services),
    facilityLabels: normalizeStringList(obj.facility_labels),
    bookingUrl: sanitizeHttpUrl(obj.booking_url),
    petTypesSupported: normalizeStringList(obj.pet_types_supported),
    editorialSummary: String(obj.editorial_summary ?? "").trim(),
    isTemporarilyClosed: isNoticeExpired ? false : obj.is_temporarily_closed === true,
    temporaryNotice: isNoticeExpired ? "" : String(obj.temporary_notice ?? "").trim(),
    temporaryNoticeUntil,
    clinicWhatsapp: String(obj.clinic_whatsapp ?? "").trim(),
    nightEmergencyHours: String(obj.night_emergency_hours ?? "").trim(),
    hospitalizationCare: String(obj.hospitalization_care ?? "").trim(),
  };
}

/**
 * Builds a Google Maps navigation/place URL from stored metadata, coordinates, or name/address.
 */
export function buildGoogleMapsPlaceUrl(place: {
  name: string;
  address: string;
  plus_code?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  parsedMetadata?: GuidePlaceMetadata;
  metadata?: unknown;
}): string {
  const meta = place.parsedMetadata ?? parseGuidePlaceMetadata(place.metadata);
  if (meta.googleMapsUrl) return meta.googleMapsUrl;

  if (meta.googlePlaceId) {
    const label = String(place.name || place.address || "Hong Kong").trim();
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(label)}&query_place_id=${encodeURIComponent(meta.googlePlaceId)}`;
  }

  const query = [place.name, place.address].map((v) => String(v ?? "").trim()).filter(Boolean).join(" ");
  if (query) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  }

  const lat = parseLeafletCoordinate(place.latitude);
  const lng = parseLeafletCoordinate(place.longitude);
  if (lat != null && lng != null) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
  }

  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("Hong Kong")}`;
}

export function buildTelHref(rawPhone: string): string {
  const clean = rawPhone.replace(/[\s\-()]/g, "").replace(/[^\d+]/g, "");
  if (!clean) return "";
  return `tel:${clean}`;
}

export function parseLeafletCoordinate(value: unknown) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function haversineMeters(a: [number, number], b: [number, number]) {
  const toRad = (v: number) => (v * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatDistanceMeters(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return "";
  if (value < 1000) return `${Math.round(value)}m`;
  const km = value / 1000;
  return `${km.toFixed(km >= 10 ? 0 : 1)}km`;
}

export function buildCoordinateKey(position: [number, number]) {
  return `${position[0].toFixed(6)},${position[1].toFixed(6)}`;
}

export function offsetOverlappingPosition(position: [number, number], index: number, total: number): [number, number] {
  if (total <= 1 || index <= 0) return position;

  const [lat, lng] = position;
  const angle = index * 2.399963229728653;
  const radiusMeters = 10 + Math.sqrt(index) * 8;
  const latOffset = (radiusMeters * Math.sin(angle)) / 111320;
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const safeCosLat = Math.abs(cosLat) < 0.0001 ? 0.0001 : cosLat;
  const lngOffset = (radiusMeters * Math.cos(angle)) / (111320 * safeCosLat);

  return [lat + latOffset, lng + lngOffset];
}

export function getGuidePlaceFeatureBadges(
  place: GuidePlaceRow,
  facilityTags: FacilityTagOption[],
): GuidePlaceFeatureBadge[] {
  const tagIds = Array.isArray(place.facility_tag_ids) ? place.facility_tag_ids : [];
  const classByLegacyKey: Record<string, string> = {
    has_grass: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    has_wash_station: "bg-sky-50 text-sky-700 ring-sky-200",
    has_fencing: "bg-violet-50 text-violet-700 ring-violet-200",
    has_parking: "bg-amber-50 text-amber-700 ring-amber-200",
  };

  const badges: GuidePlaceFeatureBadge[] = [];
  for (const tag of facilityTags) {
    const legacyKey = String(tag.legacy_key || "").trim();
    const hasLegacy = legacyKey ? (place as Record<string, unknown>)[legacyKey] === true : false;
    const hit = tagIds.includes(tag.id) || hasLegacy;
    if (!hit) continue;
    const icon = String(tag.icon || "").trim() || "🏷️";
    const label = `${icon} ${tag.name}`.trim();
    const className =
      legacyKey && legacyKey in classByLegacyKey
        ? classByLegacyKey[legacyKey]
        : "bg-slate-50 text-slate-700 ring-slate-200";
    badges.push({ key: tag.id, label, className });
  }
  return badges;
}

export function normalizeGuideTag(value: unknown) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  return raw.replace(/\s+/g, "").replace(/[^\p{Script=Han}A-Za-z0-9]/gu, "");
}

export function extractGuideItemTags(item: LifeGuideItem) {
  const tags: string[] = [];
  const push = (value: unknown) => {
    const raw = String(value ?? "").trim();
    if (!raw) return;
    tags.push(raw);
  };

  for (const name of item.subcategory_names ?? []) push(name);
  push(item.subcategory_name);
  for (const badge of item.featureBadges) push(badge.label);

  const extra = (item as GuidePlaceRow & { tags?: unknown }).tags;
  if (Array.isArray(extra)) {
    for (const entry of extra) push(entry);
  } else if (typeof extra === "string") {
    for (const part of extra.split(/[,，、|/]/g)) push(part);
  }

  return tags;
}

export function guideItemMatchesTag(item: LifeGuideItem, query: string) {
  const qRaw = String(query ?? "").trim();
  if (!qRaw || qRaw === "all") return true;
  const q = normalizeGuideTag(qRaw);
  if (!q) return true;

  const tags = extractGuideItemTags(item);
  const normalizedTags = tags.map(normalizeGuideTag).filter(Boolean);

  for (const t of normalizedTags) {
    if (t.includes(q)) return true;
  }

  const keyword = ["清洗區", "草地", "圍欄", "泊車", "車位"].map(normalizeGuideTag).find((k) => k && q.includes(k)) ?? "";
  if (keyword) {
    for (const t of normalizedTags) {
      if (t.includes(keyword)) return true;
    }
  }

  return false;
}

export function guideItemMatchesFacilityTag(item: GuidePlaceRow, facilityTag: FacilityTagOption): boolean {
  const tagIds = Array.isArray(item.facility_tag_ids) ? item.facility_tag_ids : [];
  if (tagIds.includes(facilityTag.id)) return true;
  const legacyKey = String(facilityTag.legacy_key || "").trim();
  if (legacyKey && (item as Record<string, unknown>)[legacyKey] === true) return true;
  return false;
}

export function guideItemMatchesKeyword(item: LifeGuideItem, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const meta = item.parsedMetadata;
  const rawMeta =
    item.metadata && typeof item.metadata === "object" && !Array.isArray(item.metadata)
      ? (item.metadata as Record<string, unknown>)
      : {};
  const aliases = Array.isArray(rawMeta.search_aliases)
    ? rawMeta.search_aliases.map((a) => String(a || ""))
    : [];
  const haystack = [
    item.title,
    ...aliases,
    item.address,
    item.district,
    item.category_name,
    item.subcategory_name,
    ...(item.subcategory_names ?? []),
    ...item.featureBadges.map((b) => b.label),
    ...meta.facilityLabels,
    ...meta.specialistServices,
    ...meta.petTypesSupported,
    meta.editorialSummary,
    meta.phone,
    String(rawMeta.clinic_whatsapp || ""),
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
}
