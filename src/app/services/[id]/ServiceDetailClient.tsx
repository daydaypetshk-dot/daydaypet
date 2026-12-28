"use client";

import Link from "next/link";
import { useState } from "react";

import GuidePlaceReviewsSection from "@/components/guide/GuidePlaceReviewsSection";
import GuideSubmissionModal from "@/components/guide/GuideSubmissionModal";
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
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [platformSummary, setPlatformSummary] = useState<{
    count: number;
    averageRating: number | null;
  } | null>(null);

  const cat = PET_SERVICE_CATEGORY_MAP[service.category] ?? PET_SERVICE_CATEGORY_MAP.other;
  const isInsurance = service.category === "insurance";
  const waUrl = buildWhatsAppUrl(service.whatsapp, service.name);
  const emailMatch = String(service.description || "").match(
    /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i,
  );
  const extractedEmail = emailMatch?.[0] ?? null;
  const displayHighlights = (service.highlights || []).filter(
    (h) => h && h !== "寵物相關課程" && h !== "寵物課程" && h !== "寵物傳心" && h !== "網上寵物店",
  );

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

        {/* Main Card — Mobile (md:hidden): untouched original layout */}
        <section className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm md:hidden">
          {service.image_url ? (
            <div className="relative max-h-[360px] w-full overflow-hidden bg-slate-100">
              <img
                src={service.image_url}
                alt={service.name}
                className="h-full max-h-[360px] w-full object-cover"
              />
            </div>
          ) : null}

          <div className="p-6">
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

            <h1 className="mt-3 text-2xl font-black text-slate-950">{service.name}</h1>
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

        {/* Main Card — Desktop (hidden md:block): aligned with /guide/[id] two-column layout + uncropped object-contain photo */}
        <article className="hidden overflow-hidden rounded-3xl border border-slate-200 bg-white p-8 shadow-sm md:block">
          <h1 className="text-3xl font-black leading-tight text-slate-900">{service.name}</h1>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-3 py-1 text-xs font-black text-sky-800 ring-1 ring-sky-200">
              <span>{cat.icon}</span>
              <span>{cat.label}</span>
            </span>
            {planTier === "featured" || service.is_featured ? (
              <span className="rounded-full bg-amber-400 px-3 py-1 text-xs font-black text-slate-950">
                👑 精選推薦商戶
              </span>
            ) : planTier === "pro" ? (
              <span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-black text-orange-800">
                ⭐ Pro 專業商戶
              </span>
            ) : null}
            {claimed ? (
              <span className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-black text-white">
                ✅ 已認證商戶
              </span>
            ) : null}
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-black text-emerald-800 ring-1 ring-emerald-200">
              {platformSummary && platformSummary.averageRating != null
                ? `🐾 日日寵評分 ⭐ ${platformSummary.averageRating.toFixed(1)} · ${platformSummary.count} 則`
                : "🐾 日日寵評分 · 暫無評價"}
            </span>
            <button
              type="button"
              onClick={() => setCorrectionOpen(true)}
              className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-black text-slate-700 ring-1 ring-slate-200 transition hover:bg-slate-200 hover:text-slate-900"
              title="發現資料、聯絡方式有誤或已結業？按此建議更正"
            >
              ✏️ 建議更正資料
            </button>
            {!isInsurance ? (
              <button
                type="button"
                onClick={() => {
                  setClaimOpen(true);
                  window.setTimeout(() => {
                    document
                      .getElementById("service-claim-section")
                      ?.scrollIntoView({ behavior: "smooth", block: "center" });
                  }, 60);
                }}
                className={
                  claimed
                    ? "inline-flex items-center gap-1 rounded-full bg-rose-50 px-3 py-1 text-xs font-black text-rose-700 ring-1 ring-rose-200 transition hover:bg-rose-100"
                    : "inline-flex items-center gap-1 rounded-full bg-orange-500 px-3 py-1 text-xs font-black text-white shadow-sm transition hover:bg-orange-600"
                }
              >
                {claimed ? "🚨 申訴／奪回認領" : "🏪 店主？免費認領"}
              </button>
            ) : null}
          </div>

          <div
            className={[
              "mt-6 grid items-start gap-6",
              service.image_url ? "grid-cols-2" : "grid-cols-1",
            ].join(" ")}
          >
            {/* Left column: Info card + Description + Highlights + Actions */}
            <div className="space-y-4">
              <div className="space-y-2.5 rounded-2xl bg-slate-50 p-4 text-sm font-medium text-slate-800">
                <div>
                  <span className="font-black">🏷️ 分類：</span>
                  {cat.icon} {cat.label}
                </div>
                {service.service_areas && service.service_areas.length > 0 ? (
                  <div>
                    <span className="font-black">📍 服務範圍：</span>
                    {service.service_areas.join("・")}
                  </div>
                ) : null}
                {service.price_note ? (
                  <div>
                    <span className="font-black">💰 收費參考：</span>
                    <span className="font-bold text-emerald-700">{service.price_note}</span>
                  </div>
                ) : null}
                {service.phone ? (
                  <div>
                    <span className="font-black">📞 聯絡電話：</span>
                    <a
                      href={`tel:${service.phone.replace(/[^\d+]/g, "")}`}
                      className="font-black text-emerald-700 underline"
                    >
                      {service.phone}
                    </a>
                  </div>
                ) : null}
                {service.whatsapp && waUrl ? (
                  <div>
                    <span className="font-black">💬 店舖 WhatsApp：</span>
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-black text-emerald-700 underline"
                    >
                      {service.whatsapp}
                    </a>
                  </div>
                ) : null}
                {extractedEmail ? (
                  <div>
                    <span className="font-black">✉️ 電郵：</span>
                    <a
                      href={`mailto:${extractedEmail}`}
                      className="font-black text-emerald-700 underline"
                    >
                      {extractedEmail}
                    </a>
                  </div>
                ) : null}
                {service.website_url ? (
                  <div>
                    <span className="font-black">🌐 官方網站：</span>
                    <a
                      href={service.website_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="break-all font-black text-emerald-700 underline"
                    >
                      {service.website_url.replace(/^https?:\/\//i, "")}
                    </a>
                  </div>
                ) : null}
              </div>

              {service.description ? (
                <div className="rounded-2xl bg-amber-50/85 p-4 text-sm font-semibold leading-relaxed text-slate-800 shadow-sm ring-1 ring-amber-200">
                  <div className="mb-1.5 text-xs font-black text-amber-900">📝 服務簡介</div>
                  <div className="whitespace-pre-line">{service.description}</div>
                </div>
              ) : null}

              {displayHighlights.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {displayHighlights.map((h) => (
                    <span
                      key={h}
                      className="rounded-full bg-slate-100 px-3.5 py-1.5 text-xs font-bold text-slate-700"
                    >
                      ✓ {h}
                    </span>
                  ))}
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-2">
                {waUrl ? (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-black text-white shadow-sm hover:bg-emerald-700"
                  >
                    💬 WhatsApp 查詢
                  </a>
                ) : null}
                {service.phone ? (
                  <a
                    href={`tel:${service.phone.replace(/[^\d+]/g, "")}`}
                    className="flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-slate-900 px-4 py-3 text-sm font-black text-white shadow-sm hover:bg-slate-800"
                  >
                    📞 致電查詢
                  </a>
                ) : null}
                {service.website_url ? (
                  <a
                    href={service.website_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-black text-slate-800 hover:bg-slate-50"
                  >
                    🌐 官方網站 ↗
                  </a>
                ) : null}
              </div>

              {!claimed ? (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold leading-relaxed text-slate-600">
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

            {/* Right column: Uncropped object-contain photo */}
            {service.image_url ? (
              <div className="space-y-2.5">
                <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-2xl bg-slate-50 p-4 ring-1 ring-black/5">
                  <img
                    src={service.image_url}
                    alt={service.name}
                    className="h-full w-full object-contain"
                  />
                </div>
                {!claimed ? (
                  <div className="text-[11px] font-medium text-slate-500">
                    相片整理自公開來源；商戶如欲更換或刪除相片，歡迎 WhatsApp 9359 7785 聯絡我們。
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </article>

        {/* Merchant Claim + Upgrade Entry (ONLY for non-Insurance) */}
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

        {/* DayDayPet Platform Reviews */}
        <section className="mt-6 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7">
          <GuidePlaceReviewsSection
            placeId={service.id}
            placeName={service.name}
            googleMapsHref={
              service.website_url ||
              `https://www.google.com/search?q=${encodeURIComponent(service.name + " 香港")}`
            }
            googleRating={null}
            googleReviewCount={null}
            onSummaryChange={setPlatformSummary}
          />
        </section>

        <GuideSubmissionModal
          open={correctionOpen}
          onClose={() => setCorrectionOpen(false)}
          initialMode="correction"
          placeId={service.id}
          placeName={service.name}
        />
      </main>

      <SiteFooter />
    </div>
  );
}
