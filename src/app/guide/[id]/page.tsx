import type { Metadata } from "next";
import { notFound } from "next/navigation";

import GuidePlacePageClient, { type SeoGuidePlace } from "@/app/guide/[id]/GuidePlacePageClient";
import { parseGuidePlaceMetadata } from "@/lib/pets/guide-utils";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

async function loadGuidePlace(id: string): Promise<SeoGuidePlace | null> {
  const admin = supabaseAdmin();
  const { data: place, error } = await admin
    .from("guide_places")
    .select(
      "id, category_id, subcategory_id, subcategory_ids, name, district, address, opening_hours, plus_code, latitude, longitude, image_url, image_urls, metadata, merchant_id, business_status, plan_tier, is_featured, featured_until, promo_title, promo_description",
    )
    .eq("id", id)
    .maybeSingle();

  if (error || !place) return null;

  const [{ data: cat }, { data: subs }] = await Promise.all([
    admin.from("guide_categories").select("id, name, icon").eq("id", place.category_id).maybeSingle(),
    admin
      .from("guide_subcategories")
      .select("id, name")
      .in(
        "id",
        Array.isArray(place.subcategory_ids) && place.subcategory_ids.length > 0
          ? place.subcategory_ids
          : place.subcategory_id
            ? [place.subcategory_id]
            : [],
      ),
  ]);

  const parsedMetadata = parseGuidePlaceMetadata(place.metadata);
  const imageUrls =
    Array.isArray(place.image_urls) && place.image_urls.length > 0
      ? (place.image_urls as string[])
      : place.image_url
        ? [String(place.image_url)]
        : [];

  return {
    id: place.id,
    name: place.name,
    district: place.district || "全港",
    address: place.address || "",
    opening_hours: place.opening_hours ?? null,
    plus_code: place.plus_code ?? null,
    latitude: place.latitude ?? null,
    longitude: place.longitude ?? null,
    image_urls: imageUrls,
    category_name: cat?.name || "香港寵物指南",
    category_icon: cat?.icon || "📍",
    subcategory_names: (subs ?? []).map((s) => s.name),
    parsedMetadata,
    merchant_id: place.merchant_id ?? null,
    business_status: (place.business_status as "unclaimed" | "claimed") || "unclaimed",
    plan_tier: (place.plan_tier as "free" | "pro" | "featured") || "free",
    is_featured: Boolean(place.is_featured),
    featured_until: place.featured_until ?? null,
    promo_title: place.promo_title ?? null,
    promo_description: place.promo_description ?? null,
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const place = await loadGuidePlace(id);
  if (!place) {
    return { title: "找不到地點｜日日寵 DayDayPet" };
  }

  const meta = place.parsedMetadata;
  const title = `${place.name}｜${place.district}${place.category_name}｜日日寵 DayDayPet`;
  const descParts = [
    meta.editorialSummary ? meta.editorialSummary : `${place.name} 位於${place.district}（${place.address}）`,
    meta.is24hEmergency ? "🚑 提供 24 小時急診服務" : "",
    meta.temporaryNotice ? `⚠️ ${meta.temporaryNotice}` : "",
    meta.phone ? `電話：${meta.phone}` : "",
    meta.rating ? `Google ${meta.rating.toFixed(1)}⭐` : "",
  ].filter(Boolean);
  const description = descParts.join(" · ");
  const ogImage = place.image_urls.length > 0 ? place.image_urls[0] : "/logo.png";

  const isQaItem = /(?:【QA|QA測試|QA商戶|測試商戶|請勿上架|\bQA\b)/i.test(place.name || "");

  return {
    title,
    description,
    ...(isQaItem ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      title,
      description,
      siteName: "日日寵 DayDayPet",
      images: [{ url: ogImage, alt: `${place.name}｜日日寵 DayDayPet` }],
      locale: "zh_HK",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImage],
    },
  };
}

export default async function GuidePlaceSeoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const place = await loadGuidePlace(id);
  if (!place) notFound();

  const meta = place.parsedMetadata;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": place.category_name.includes("獸醫") ? "VeterinaryCare" : "LocalBusiness",
    name: place.name,
    address: {
      "@type": "PostalAddress",
      streetAddress: place.address,
      addressLocality: place.district,
      addressRegion: "Hong Kong",
      addressCountry: "HK",
    },
    ...(meta.phone ? { telephone: meta.phone } : {}),
    ...(meta.website ? { url: meta.website } : {}),
    ...(place.image_urls.length > 0 ? { image: place.image_urls } : {}),
    ...(place.latitude != null && place.longitude != null
      ? {
          geo: {
            "@type": "GeoCoordinates",
            latitude: place.latitude,
            longitude: place.longitude,
          },
        }
      : {}),
    ...(meta.rating != null && meta.reviewCount != null
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: meta.rating,
            reviewCount: meta.reviewCount,
          },
        }
      : {}),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <GuidePlacePageClient place={place} />
    </>
  );
}
