export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";

import { SiteFooter } from "@/components/SiteFooterNotice";
import SosCaseRetentionFooter, {
  type NearbySosPetItem,
} from "@/components/sos/SosCaseRetentionFooter";
import SosMobileFab from "@/components/sos/SosMobileFab";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";
import { getDisplayAddress } from "@/lib/pets/display";
import { maskPhoneNumbersInText, shouldHidePetPhone } from "@/lib/pets/phone-mask";
import { supabaseAdmin } from "@/lib/supabase/admin";
import SosShareRedirect from "./SosShareRedirect";

type PetShareRow = {
  id: string;
  pet_name: string;
  breed: string | null;
  pet_type: string | null;
  district: string | null;
  location: string | null;
  manual_address: string | null;
  image_url: string | null;
  lost_time: string | null;
  features: string | null;
  phone: string | null;
  case_type: string | null;
  status: string | null;
  enable_privacy: boolean | null;
  source_type: string | null;
  source_url: string | null;
  source_link: string | null;
  user_id: string | null;
  timeline: Array<{ time?: string; text?: string; imageUrl?: string | null }> | null;
  created_at: string | null;
};

async function getRequestOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "";
  const proto = h.get("x-forwarded-proto") || "https";
  const fallback = process.env.NEXT_PUBLIC_SITE_URL || "https://www.daydaypethk.com";
  if (!host) return fallback;
  return `${proto}://${host}`;
}

async function fetchPetRow(id: string) {
  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("pets")
    .select(
      "id,pet_name,breed,pet_type,district,location,manual_address,image_url,lost_time,features,phone,case_type,status,enable_privacy,source_type,source_url,source_link,user_id,timeline,created_at",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) {
    console.error("[sos/[id]] fetchPetRow error:", error.message);
  }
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

function formatHktTime(raw: string | null | undefined): string {
  const text = String(raw || "").trim();
  if (!text) return "未提供";
  const d = new Date(text);
  if (Number.isNaN(d.getTime())) return text;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const hh = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")} ${hh}:${get("minute")}`;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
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
      title = `✅【已尋回】${pet.pet_name} 已經安全返屋企！｜日日寵`;
      description = `好消息！喺${locPrefix}走失嘅「${pet.pet_name}」已經平安尋回，多謝各位街坊同義工幫手轉發！`;
    } else if (caseType === "found" || caseType === "rescued" || caseType === "found_rescued") {
      title = `🐾【拾獲毛孩】${locPrefix}發現 ${pet.pet_name}，急尋主人！｜日日寵`;
      description = `請幫手轉發尋主人！喺${locPrefix}拾獲「${pet.pet_name}」${featureText ? `，特徵：${featureText}` : ""}。點擊查看相片及聯絡方法。`;
    } else if (caseType === "sighting" || caseType === "spotted_unrescued") {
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
    (pet.status !== "approved" && pet.status !== "resolved" && pet.status !== "reunited") ||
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

async function fetchNearbyUnresolvedPets(
  currentPetId: string,
  district?: string | null,
  petType?: string | null,
): Promise<NearbySosPetItem[]> {
  const admin = supabaseAdmin();
  const { data } = await admin
    .from("pets")
    .select("id,pet_name,pet_type,breed,district,location,manual_address,lost_time,created_at,image_url,case_type")
    .eq("status", "approved")
    .neq("id", currentPetId)
    .order("created_at", { ascending: false })
    .limit(80);

  const rows = ((data ?? []) as NearbySosPetItem[]).filter(
    (p) => !/(?:【QA|QA測試|測試個案|\bQA\b)/i.test(String(p.pet_name || "")),
  );
  if (rows.length === 0) return [];

  const normDist = String(district || "").trim();
  const normType = String(petType || "").trim().toLowerCase();
  const scored = rows.map((p) => {
    const sameDistrict =
      Boolean(normDist) &&
      (String(p.district || "").trim() === normDist ||
        String(p.location || "").includes(normDist.replace(/區$/, "")));
    const sameSpecies =
      Boolean(normType) && String(p.pet_type || "").trim().toLowerCase() === normType;
    const rank = (sameDistrict ? 2 : 0) + (sameSpecies ? 1 : 0);
    const ts = Date.parse(String(p.created_at || p.lost_time || "")) || 0;
    return { p, rank, ts };
  });
  scored.sort((a, b) => b.rank - a.rank || b.ts - a.ts);
  return scored.slice(0, 4).map((x) => x.p);
}

export default async function SosSharePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ standalone?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const forceStandalone = sp?.standalone === "1";
  const pet = await fetchPetRow(id);

  // Only redirect to the live SOS map when the case is actively approved on the map
  // and not explicitly requested in standalone mode (prevents any redirect loop!).
  if (pet && pet.status === "approved" && !forceStandalone) {
    const redirectTo = `/?petId=${encodeURIComponent(id)}`;
    return <SosShareRedirect to={redirectTo} />;
  }

  const isReunited = pet?.status === "resolved" || pet?.status === "reunited";
  const nearbyUnresolved = pet
    ? await fetchNearbyUnresolvedPets(pet.id, pet.district, pet.pet_type)
    : [];
  const hidePhone = pet ? shouldHidePetPhone(pet) : true;
  const rawFeatures = String(pet?.features || "").replace(/\uFFFC/g, "").trim();
  const displayFeatures = rawFeatures
    ? hidePhone
      ? maskPhoneNumbersInText(rawFeatures)
      : rawFeatures
    : "未有補充特徵";
  const locationText = pet
    ? getDisplayAddress(pet.location || "", pet.manual_address) || pet.district || "香港"
    : "";
  const publicTimeline = Array.isArray(pet?.timeline)
    ? pet.timeline.filter((item) => !/^(?:🐱|🌐)\s*來源：/.test(String(item?.text || "").trim()))
    : [];

  return (
    <div className="min-h-[100svh] bg-[#faf8f5] text-slate-900">
      <UnifiedSiteHeader activeNav="sos" />

      <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
        {!pet ? (
          <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <div className="text-4xl">🐾</div>
            <h1 className="mt-3 text-xl font-black text-slate-900">搵唔到呢宗尋寵個案</h1>
            <p className="mt-2 text-sm font-medium text-slate-600">
              個案可能已經下架、刪除或者連結有誤，請返回首頁查看最新尋寵地圖。
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href="/"
                className="inline-flex min-h-[44px] items-center justify-center rounded-2xl bg-slate-900 px-5 py-2.5 text-sm font-black text-white hover:bg-slate-800"
              >
                🏠 返回 SOS 尋寵地圖
              </Link>
              <Link
                href="/reunited"
                className="inline-flex min-h-[44px] items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-2.5 text-sm font-black text-emerald-800 hover:bg-emerald-100"
              >
                🎉 查看已尋回個案
              </Link>
            </div>
          </div>
        ) : (
          <article className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            {/* Prominent Status Banner at Top */}
            {isReunited ? (
              <div className="bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-4 text-white sm:px-6">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-black text-emerald-700 shadow-sm">
                    ✅ 已尋回
                  </span>
                  <span className="text-base font-black sm:text-lg">
                    好消息！毛孩已經平安尋回・個案已結案
                  </span>
                </div>
                <p className="mt-1 text-xs font-semibold text-emerald-50">
                  多謝各位街坊同義工幫手留意及轉發，此個案無需再轉發急尋。
                </p>
              </div>
            ) : (
              <div className="bg-slate-900 px-5 py-3.5 text-white sm:px-6">
                <div className="text-sm font-black">
                  {pet.status === "pending"
                    ? "⏳ 此個案正等待審批上架"
                    : "📋 尋寵個案專頁"}
                </div>
              </div>
            )}

            {/* Uncropped Hero Photo */}
            {pet.image_url ? (
              <div className="relative flex h-[280px] max-h-[46vh] w-full items-center justify-center overflow-hidden bg-slate-900/5 sm:h-[360px]">
                <img
                  src={pet.image_url}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-55 blur-xl"
                />
                <img
                  src={pet.image_url}
                  alt={pet.pet_name || "尋寵毛孩相片"}
                  className="relative z-10 h-full w-full object-contain"
                />
              </div>
            ) : null}

            <div className="space-y-4 p-5 sm:p-6">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-black text-slate-900 sm:text-3xl">
                    {pet.pet_name || "未命名毛孩"}
                  </h1>
                  {pet.breed && pet.breed !== pet.pet_name ? (
                    <span className="rounded-full bg-orange-50 px-3 py-1 text-xs font-black text-orange-800 ring-1 ring-orange-200">
                      🏷️ {pet.breed}
                    </span>
                  ) : null}
                  {isReunited ? (
                    <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-black text-emerald-800">
                      ✅ 已尋回
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="space-y-2 rounded-2xl bg-slate-50 p-4 text-sm font-medium text-slate-800 sm:text-base">
                <div>
                  <span className="font-black">📍 地點：</span>
                  {pet.district && !locationText.includes(pet.district)
                    ? `${pet.district} · ${locationText}`
                    : locationText}
                </div>
                <div>
                  <span className="font-black">⏰ 時間：</span>
                  {formatHktTime(pet.lost_time)}
                </div>
                {!isReunited && !hidePhone && pet.phone ? (
                  <div>
                    <span className="font-black">📞 聯絡電話：</span>
                    <a href={`tel:${pet.phone}`} className="font-black text-emerald-700 underline">
                      {pet.phone}
                    </a>
                  </div>
                ) : null}
              </div>

              <div className="rounded-2xl bg-slate-50 p-4 text-sm font-medium leading-relaxed text-slate-700 sm:text-base">
                <div className="mb-1.5 text-xs font-black text-slate-500">🐾 毛孩特徵</div>
                <div className="whitespace-pre-line">{displayFeatures}</div>
              </div>

              {publicTimeline.length > 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="mb-2.5 text-sm font-black text-slate-900">🕒 目擊及進度紀錄</div>
                  <div className="space-y-2.5">
                    {publicTimeline.map((entry, idx) => (
                      <div key={idx} className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700">
                        <div className="text-xs font-black text-slate-500">{entry.time || ""}</div>
                        <div className="mt-0.5 font-medium">
                          {hidePhone ? maskPhoneNumbersInText(entry.text || "") : entry.text || ""}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap gap-3 pt-2">
                <Link
                  href="/"
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-2xl bg-slate-900 px-5 py-3 text-sm font-black text-white shadow-sm hover:bg-slate-800"
                >
                  🗺️ 返回 SOS 尋寵地圖
                </Link>
                <Link
                  href="/reunited"
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3 text-sm font-black text-emerald-800 hover:bg-emerald-100"
                >
                  🎉 查看更多已尋回個案
                </Link>
              </div>
            </div>
          </article>
        )}

        {pet ? (
          <SosCaseRetentionFooter
            currentPetId={pet.id}
            currentDistrict={pet.district}
            currentPetType={pet.pet_type}
            initialNearbyPets={nearbyUnresolved}
          />
        ) : null}
      </main>

      <SiteFooter />
      <SosMobileFab bottomClassName="bottom-5" />
    </div>
  );
}
