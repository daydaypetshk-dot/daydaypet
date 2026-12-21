export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { headers } from "next/headers";

import SosShareRedirect from "./SosShareRedirect";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getDisplayAddress } from "@/lib/pets/display";
import { maskPhoneNumbersInText, shouldHidePetPhone } from "@/lib/pets/phone-mask";

type PetShareRow = {
  id: string;
  pet_name: string;
  location: string | null;
  manual_address: string | null;
  image_url: string | null;
  lost_time: string | null;
  features: string | null;
  case_type: string | null;
  status: string | null;
  enable_privacy: boolean | null;
  source_type: string | null;
  source_url: string | null;
  source_link: string | null;
  user_id: string | null;
};

async function getRequestOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "";
  const proto = h.get("x-forwarded-proto") || "https";
  const fallback = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  if (!host) return fallback;
  return `${proto}://${host}`;
}

async function fetchPetRow(id: string) {
  const admin = supabaseAdmin();
  const { data } = await admin
    .from("pets")
    .select("id,pet_name,location,manual_address,image_url,lost_time,features,case_type,status,enable_privacy,source_type,source_url,source_link,user_id")
    .eq("id", id)
    .maybeSingle();
  return (data ?? null) as PetShareRow | null;
}

function toAbsoluteUrl(origin: string, value: string | null | undefined) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    return new URL(raw, origin).toString();
  } catch {
    return "";
  }
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const origin = await getRequestOrigin();
  const shareUrl = `${origin}/sos/${encodeURIComponent(id)}`;
  const pet = await fetchPetRow(id);

  const locationName = pet ? getDisplayAddress(pet.location || "", pet.manual_address) : "";
  const locPrefix = locationName ? `${locationName}` : "香港";
  const rawFeature = String(pet?.features || "").replace(/\uFFFC/g, "").trim();
  const featureText = pet && shouldHidePetPhone(pet) ? maskPhoneNumbersInText(rawFeature) : rawFeature;
  const isReunited = pet?.status === "reunited" || pet?.status === "resolved";
  const caseType = String(pet?.case_type || "lost").toLowerCase();

  let title = "🚨【日日寵】香港 SOS 尋寵地圖";
  let description = `請幫手轉發！點擊連結查看毛孩最新尋寵位置及目擊時間軸：${shareUrl}`;

  if (pet?.pet_name) {
    if (isReunited) {
      title = `🎉【已尋回】${pet.pet_name} 已經安全返屋企！｜日日寵`;
      description = `好消息！喺${locPrefix}走失嘅「${pet.pet_name}」已經平安尋回，多謝各位街坊同義工幫手轉發！`;
    } else if (caseType === "found" || caseType === "rescued") {
      title = `🐾【拾獲毛孩】${locPrefix}發現 ${pet.pet_name}，急尋主人！｜日日寵`;
      description = `請幫手轉發尋主人！喺${locPrefix}拾獲「${pet.pet_name}」${featureText ? `，特徵：${featureText}` : ""}。點擊查看相片及聯絡方法。`;
    } else if (caseType === "sighting") {
      title = `👀【目擊回報】${locPrefix}發現 ${pet.pet_name}｜日日寵`;
      description = `街坊於${locPrefix}目擊「${pet.pet_name}」${featureText ? `，特徵：${featureText}` : ""}。點擊查看地圖座標及最新線索。`;
    } else {
      title = `🚨【緊急尋寵】${locPrefix}走失 ${pet.pet_name}，請幫手轉發！｜日日寵`;
      description = `急尋！於${locPrefix}走失「${pet.pet_name}」${featureText ? `，特徵：${featureText}` : ""}。如有目擊請即點擊回報座標或聯絡主人！`;
    }
  }

  const imageUrl = toAbsoluteUrl(origin, pet?.image_url) || `${origin}/logo.png`;

  const isQaOrUnpublished =
    !pet ||
    (pet.status !== "approved" && pet.status !== "resolved") ||
    /(?:【QA|QA測試|測試個案|測試貓|測試狗|\bQA\b)/i.test(pet.pet_name || "");

  return {
    metadataBase: new URL(origin),
    title,
    description,
    ...(isQaOrUnpublished ? { robots: { index: false, follow: false } } : {}),
    alternates: {
      canonical: shareUrl,
    },
    openGraph: {
      title,
      description,
      url: shareUrl,
      type: "article",
      siteName: "日日寵 DayDayPet 尋寵地圖",
      locale: "zh_HK",
      images: [
        {
          url: imageUrl,
          width: 1200,
          height: 630,
          alt: pet?.pet_name ? `${pet.pet_name} 尋寵相片` : "日日寵 DayDayPet 尋寵地圖",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [imageUrl],
    },
  };
}

export default async function SosSharePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const redirectTo = `/?petId=${encodeURIComponent(id)}`;
  return <SosShareRedirect to={redirectTo} />;
}
