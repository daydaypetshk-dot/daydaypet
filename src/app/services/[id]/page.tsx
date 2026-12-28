export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PET_SERVICE_CATEGORY_MAP, type PetServiceItem } from "@/lib/services/constants";
import { supabaseAdmin } from "@/lib/supabase/admin";
import ServiceDetailClient from "./ServiceDetailClient";

const DEFAULT_SERVICE_GUIDE_CATEGORY_ID = "9995e502-7f8e-48bd-8b05-44eb6d57f700"; // 寵物店 fallback for shadow place record

async function loadServiceAndMerchantState(id: string) {
  const admin = supabaseAdmin();
  const { data: service } = await admin
    .from("pet_services")
    .select("*")
    .eq("id", id)
    .eq("is_active", true)
    .maybeSingle();

  if (!service) return null;
  const rawItem = service as PetServiceItem;
  const hl = Array.isArray(rawItem.highlights) ? rawItem.highlights.map(String) : [];
  const item: PetServiceItem =
    rawItem.category === "other" && hl.includes("寵物相關課程")
      ? { ...rawItem, category: "courses" }
      : rawItem.category === "other" && hl.includes("寵物傳心")
        ? { ...rawItem, category: "pet-communication" }
        : rawItem.category === "other" && hl.includes("網上寵物店")
          ? { ...rawItem, category: "online-shop" }
          : rawItem;

  let claimed = false;
  let planTier: "free" | "pro" | "featured" = "free";
  let merchantId: string | null = null;

  // Ensure a synced guide_places record for ALL services (including insurance) so DayDayPet platform reviews work everywhere.
  {
    const { data: existingPlace } = await admin
      .from("guide_places")
      .select("id,business_status,merchant_id,plan_tier")
      .eq("id", item.id)
      .maybeSingle();

    if (existingPlace) {
      claimed = existingPlace.business_status === "claimed" || Boolean(existingPlace.merchant_id);
      merchantId = existingPlace.merchant_id ?? null;
      planTier = (existingPlace.plan_tier as "free" | "pro" | "featured") || "free";
    } else {
      await admin.from("guide_places").upsert(
        {
          id: item.id,
          category_id: DEFAULT_SERVICE_GUIDE_CATEGORY_ID,
          name: item.name,
          district: item.service_areas?.[0] || "全港 / 上門服務",
          address: (item.service_areas || []).join("・") || "全港服務",
          image_url: item.image_url || null,
          image_urls: item.image_url ? [item.image_url] : [],
          source: "pet_service_directory",
          business_status: "unclaimed",
          plan_tier: "free",
          metadata: {
            phone: item.phone || item.whatsapp || "",
            website: item.website_url || "",
            description: item.description || "",
            serviceCategory: item.category,
          },
        },
        { onConflict: "id" },
      );
    }
  }

  return { item, claimed, planTier, merchantId };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const data = await loadServiceAndMerchantState(id);
  if (!data) return { title: "找不到服務商｜日日寵 DayDayPet" };
  const cat = PET_SERVICE_CATEGORY_MAP[data.item.category] ?? PET_SERVICE_CATEGORY_MAP.other;
  return {
    title: `${data.item.name}（${cat.shortLabel}）｜日日寵 DayDayPet`,
    description: data.item.description || data.item.tagline || `${data.item.name} — 香港寵物服務專頁`,
  };
}

export default async function ServiceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const data = await loadServiceAndMerchantState(id);
  if (!data) notFound();

  return (
    <ServiceDetailClient
      service={data.item}
      claimed={data.claimed}
      planTier={data.planTier}
      merchantId={data.merchantId}
    />
  );
}
