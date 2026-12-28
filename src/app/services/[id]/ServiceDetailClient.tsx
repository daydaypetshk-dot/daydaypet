"use client";

import Link from "next/link";
import { useState } from "react";

import GuidePlaceReviewsSection from "@/components/guide/GuidePlaceReviewsSection";
import MerchantClaimSection from "@/components/guide/MerchantClaimSection";
import { SiteFooter } from "@/components/SiteFooterNotice";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";
import {
  buildWhatsAppUrl,
  PET_SERVICE_CATEGORY_MAP,
  type PetServiceItem,
} from "@/lib/services/constants";
import { shareWithNativeFallback } from "@/lib/share/native-share";

type Props = {
  service: PetServiceItem;
  claimed: boolean;
  planTier: "free" | "pro" | "featured";
  merchantId: string | null;
};

export default function ServiceDetailClient({
  service,
  claimed,
  planTier,
}: Props) {
  const [copied, setCopied] = useState(false);
  const [claimOpen, setClaimOpen] = useState(false);

  const cat = PET_SERVICE_CATEGORY_MAP[service.category] ?? PET_SERVICE_CATEGORY_MAP.other;
  const isInsurance = service.category === "insurance";
  const waUrl = buildWhatsAppUrl(service.whatsapp, service.name);

  const handleShare = async () => {
    const res = await shareWithNativeFallback({
      title: service.name,
      text: `${service.name}（${cat.shortLabel}）｜日日寵 DayDayPet`,
      url: window.location.href,
    });
    if (res === "copied") {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    }
  };

  return (
    <div className="min-h-[100svh] bg-[#faf8f5] text-slate-900">
      <UnifiedSiteHeader activeNav="services" />

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Top bar: back + share */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <Link
            href="/services"
            className="inline-flex min-h-[44px] items-center rounded-2xl bg-white px-4 py-2 text-sm font-black text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50"
          >
            <span className="sm:hidden">← 返回服務/網店</span>
            <span className="hidden sm:inline">← 返回保險/Call車/上門/網店</span>
          </Link>
          <button
            type="button"
            onClick={() => void handleShare()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl bg-white px-4 py-2 text-sm font-black text-slate-800 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50"
          >
            {copied ? "✅ 已複製連結" : "📤 分享專頁"}
          </button>
        </div>

        {/* Main Card */}
        <section className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm">
          {service.image_url ? (
            <div className="relative max-h-[360px] w-full overflow-hidden bg-slate-100">
              <img
                src={service.image_url}
                alt={service.name}
                className="h-full max-h-[360px] w-full object-cover"
              />
            </div>
          ) : null}

          <div className="p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-3 py-1 text-xs font-black text-sky-800 ring-1 ring-sky-200">
                <span>{cat.icon}</span>
                <span>{cat.label}</span>
              </span>
              {claimed ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-black text-emerald-800">
                  ✅ 已認證商戶
                </span>
              ) : null}
              {planTier === "featured" || service.is_featured ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-3 py-1 text-xs font-black text-slate-950">
                  👑 精選推薦商戶
                </span>
              ) : planTier === "pro" ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-3 py-1 text-xs font-black text-orange-800">
                  ⭐ Pro 專業商戶
                </span>
              ) : null}
            </div>

            <h1 className="mt-3 text-2xl font-black text-slate-950 sm:text-3xl">{service.name}</h1>
            {service.tagline ? (
              <p className="mt-1.5 text-base font-bold text-sky-700">{service.tagline}</p>
            ) : null}

            {service.description ? (
              <p className="mt-4 whitespace-pre-line text-base font-medium leading-relaxed text-slate-700">
                {service.description}
              </p>
            ) : null}

            {service.highlights && service.highlights.length > 0 ? (
              <div className="mt-5 flex flex-wrap gap-2">
                {service.highlights.map((h) => (
                  <span
                    key={h}
                    className="rounded-full bg-slate-100 px-3.5 py-1.5 text-xs font-bold text-slate-700"
                  >
                    ✓ {h}
                  </span>
                ))}
              </div>
            ) : null}

            <div className="mt-5 space-y-2 rounded-2xl bg-slate-50 p-4 text-sm font-semibold text-slate-700">
              {service.service_areas && service.service_areas.length > 0 ? (
                <div>📍 服務範圍：{service.service_areas.join("・")}</div>
              ) : null}
              {service.price_note ? (
                <div className="font-bold text-emerald-700">💰 收費參考：{service.price_note}</div>
              ) : null}
              {service.phone ? <div>📞 電話：{service.phone}</div> : null}
            </div>

            {/* Contact CTA buttons */}
            <div className="mt-5 flex flex-wrap gap-2.5">
              {waUrl ? (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-black text-white shadow-sm hover:bg-emerald-700"
                >
                  💬 WhatsApp 查詢
                </a>
              ) : null}
              {service.phone ? (
                <a
                  href={`tel:${service.phone.replace(/[^\d+]/g, "")}`}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl bg-slate-900 px-5 py-3 text-sm font-black text-white shadow-sm hover:bg-slate-800"
                >
                  📞 致電查詢
                </a>
              ) : null}
              {service.website_url ? (
                <a
                  href={service.website_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-black text-slate-800 shadow-sm hover:bg-slate-50"
                >
                  🌐 官方網站 ↗
                </a>
              ) : null}
            </div>

            {/* Public source & takedown notice (Item 5) */}
            {!claimed ? (
              <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold leading-relaxed text-slate-600">
                ℹ️ 資料由公開來源整理，如有錯誤或想下架，請聯絡我們：{" "}
                <a
                  href={`https://wa.me/85293597785?text=${encodeURIComponent(`你好，我係「${service.name}」負責人，想查詢資料更正或下架事宜。`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-black text-emerald-700 underline"
                >
                  WhatsApp 9359 7785
                </a>{" "}
                或{" "}
                <a href="mailto:info@daydaypethk.com" className="font-black text-emerald-700 underline">
                  info@daydaypethk.com
                </a>
                。
              </div>
            ) : null}
          </div>
        </section>

        {/* Merchant Claim + Upgrade Entry (ONLY for Call Car & Home Services — NEVER for Insurance!) */}
        {!isInsurance ? (
          <section className="mt-6">
            {claimed ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-emerald-200 bg-emerald-50/70 p-5 shadow-sm">
                <div>
                  <div className="text-sm font-black text-emerald-950">
                    ✅ 此服務商專頁已完成官方認領
                  </div>
                  <p className="mt-0.5 text-xs font-semibold text-emerald-800">
                    商戶負責人可登入商戶中心更新資料、回覆評論，或升級 Pro（HK$198／月）／精選置頂（HK$398／月）推廣方案（唔抽佣、唔使年付）。
                  </p>
                </div>
                <Link
                  href="/merchant"
                  className="inline-flex min-h-[44px] items-center rounded-2xl bg-emerald-600 px-4 py-2.5 text-xs font-black text-white shadow-sm hover:bg-emerald-700"
                >
                  🏪 進入商戶中心／升級方案
                </Link>
              </div>
            ) : (
              <MerchantClaimSection
                sectionId="service-claim-section"
                placeId={service.id}
                placeName={service.name}
                claimed={claimed}
                open={claimOpen}
                onToggleOpen={() => setClaimOpen((prev) => !prev)}
              />
            )}
          </section>
        ) : null}

        {/* DayDayPet Platform Reviews (available on ALL service pages including insurance) */}
        <section className="mt-6 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7">
          <GuidePlaceReviewsSection
            placeId={service.id}
            placeName={service.name}
            googleMapsHref={service.website_url || `https://www.google.com/search?q=${encodeURIComponent(service.name + " 香港")}`}
            googleRating={null}
            googleReviewCount={null}
          />
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
