"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import GuidePlaceReviewsSection from "@/components/guide/GuidePlaceReviewsSection";
import GuidePlaceShopSection from "@/components/guide/GuidePlaceShopSection";
import GuideSubmissionModal from "@/components/guide/GuideSubmissionModal";
import { trackGuidePlaceEvent } from "@/lib/analytics/track-place";
import {
  buildGoogleMapsPlaceUrl,
  buildTelHref,
  type GuidePlaceMetadata,
} from "@/lib/pets/guide-utils";
import { SiteFooter } from "@/components/SiteFooterNotice";
import { useSiteLogo } from "@/lib/site-logo/client";

export type SeoGuidePlace = {
  id: string;
  name: string;
  district: string;
  address: string;
  opening_hours: string | null;
  plus_code: string | null;
  latitude: number | null;
  longitude: number | null;
  image_urls: string[];
  category_name: string;
  category_icon: string;
  subcategory_names: string[];
  parsedMetadata: GuidePlaceMetadata;
  merchant_id: string | null;
  business_status: "unclaimed" | "claimed";
  plan_tier: "free" | "pro" | "featured";
  is_featured: boolean;
  featured_until: string | null;
  promo_title: string | null;
  promo_description: string | null;
};

export default function GuidePlacePageClient({ place }: { place: SeoGuidePlace }) {
  const { effectiveLogoUrl } = useSiteLogo();
  const [selectedImg, setSelectedImg] = useState(0);
  const [platformSummary, setPlatformSummary] = useState<{
    count: number;
    averageRating: number | null;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const [claimOpen, setClaimOpen] = useState(false);
  const [claimName, setClaimName] = useState("");
  const [claimPhone, setClaimPhone] = useState("");
  const [claimEmail, setClaimEmail] = useState("");
  const [claimNote, setClaimNote] = useState("");
  const [submittingClaim, setSubmittingClaim] = useState(false);
  const [claimFeedback, setClaimFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [correctionOpen, setCorrectionOpen] = useState(false);

  useEffect(() => {
    trackGuidePlaceEvent(place.id, "view");
  }, [place.id]);

  const meta = place.parsedMetadata;
  const telHref = buildTelHref(meta.phone);
  const googleMapsHref = buildGoogleMapsPlaceUrl({
    name: place.name,
    address: place.address,
    plus_code: place.plus_code,
    latitude: place.latitude,
    longitude: place.longitude,
    parsedMetadata: meta,
  });

  const claimed = place.business_status === "claimed" || Boolean(place.merchant_id);
  const isPublicPark = /公園|草地|休憩/.test(place.category_name);
  const featured = place.is_featured || place.plan_tier === "featured";
  const primaryImage = place.image_urls[selectedImg] ?? place.image_urls[0] ?? "";

  const handleSubmitClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingClaim) return;
    setSubmittingClaim(true);
    setClaimFeedback(null);
    try {
      const res = await fetch("/api/merchant/claims", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          place_id: place.id,
          applicant_name: claimName.trim(),
          applicant_phone: claimPhone.trim(),
          applicant_email: claimEmail.trim(),
          business_proof_note: claimNote.trim(),
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (res.status === 401) {
        setClaimFeedback({
          tone: "error",
          text: "請先返回首頁登入日日寵會員帳號，再提交商戶認領申請。",
        });
        return;
      }
      if (!res.ok || !json?.ok) throw new Error(json?.error || "提交認領申請失敗");
      setClaimFeedback({
        tone: "success",
        text: "✅ 已收到你的商戶認領申請！管理員核實批准後，你即可在「🏪 商戶管理中心」管理資料、上架 E-Shop 及回覆評論。",
      });
      setClaimName("");
      setClaimPhone("");
      setClaimEmail("");
      setClaimNote("");
    } catch (err) {
      setClaimFeedback({
        tone: "error",
        text: err instanceof Error && err.message ? err.message : "提交認領申請失敗",
      });
    } finally {
      setSubmittingClaim(false);
    }
  };

  const handleCopyShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFDF9] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-gray-100 bg-white">
        <div className="relative hidden h-28 w-full items-center justify-between px-6 xl:flex">
          <Link href="/" className="flex shrink-0 items-center">
            <img
              key={effectiveLogoUrl}
              src={effectiveLogoUrl}
              alt="日日寵"
              className="h-24 w-auto object-contain"
              loading="eager"
              onLoad={(e) => {
                e.currentTarget.style.display = "";
              }}
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
          </Link>

          <div className="absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
            <div className="flex items-center gap-1 rounded-2xl bg-slate-100 p-1">
              <Link
                href="/?mode=sos"
                className="whitespace-nowrap rounded-2xl px-3.5 py-2.5 text-center text-sm font-black text-slate-700 hover:bg-white/80"
              >
                🚨 SOS 尋寵地圖
              </Link>
              <Link
                href="/?mode=life"
                className="whitespace-nowrap rounded-2xl bg-emerald-600 px-3.5 py-2.5 text-center text-sm font-black text-white shadow"
              >
                🐾 寵物指南地圖
              </Link>
              <Link
                href="/services"
                className="whitespace-nowrap rounded-2xl px-3.5 py-2.5 text-center text-sm font-black text-slate-700 hover:bg-white/80"
              >
                🚗 保險・Call車・上門
              </Link>
              <Link
                href="/adopt"
                className="whitespace-nowrap rounded-2xl px-3.5 py-2.5 text-center text-sm font-black text-slate-700 hover:bg-white/80"
              >
                ❤️ 寵物領養
              </Link>
              <Link
                href="/shop"
                className="whitespace-nowrap rounded-2xl px-3.5 py-2.5 text-center text-sm font-black text-slate-700 hover:bg-white/80"
              >
                🛍️ 寵物市集
              </Link>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleCopyShare()}
            className="rounded-2xl bg-slate-100 px-4 py-2.5 text-sm font-black text-slate-700 ring-1 ring-slate-200 hover:bg-slate-200/80"
          >
            {copied ? "✅ 已複製分享連結" : "🔗 複製分享連結"}
          </button>
        </div>

        <div className="flex w-full flex-col gap-2 px-3 py-2 sm:px-5 xl:hidden">
          <div className="flex w-full items-center justify-between">
            <Link href="/" className="flex shrink-0 items-center">
              <img
                key={effectiveLogoUrl}
                src={effectiveLogoUrl}
                alt="日日寵"
                className="h-12 w-auto object-contain sm:h-14"
                loading="eager"
                onLoad={(e) => {
                  e.currentTarget.style.display = "";
                }}
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
            </Link>
            <button
              type="button"
              onClick={() => void handleCopyShare()}
              className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-black text-slate-700 ring-1 ring-slate-200"
            >
              {copied ? "✅ 已複製" : "🔗 分享"}
            </button>
          </div>
          <div className="grid w-full grid-cols-5 gap-1">
            <Link
              href="/?mode=sos"
              className="inline-flex items-center justify-center whitespace-nowrap rounded-full bg-slate-100 px-1.5 py-1.5 text-[11px] font-bold text-slate-700 shadow-sm ring-1 ring-slate-200 sm:text-xs"
            >
              <span className="sm:hidden">🚨 SOS</span>
              <span className="hidden sm:inline">🚨 SOS 尋寵</span>
            </Link>
            <Link
              href="/?mode=life"
              className="inline-flex items-center justify-center whitespace-nowrap rounded-full bg-emerald-600 px-1.5 py-1.5 text-[11px] font-bold text-white shadow-sm sm:text-xs"
            >
              <span className="sm:hidden">🐾 地圖</span>
              <span className="hidden sm:inline">🐾 寵物指南地圖</span>
            </Link>
            <Link
              href="/services"
              className="inline-flex items-center justify-center whitespace-nowrap rounded-full bg-slate-100 px-1.5 py-1.5 text-[11px] font-bold text-slate-700 shadow-sm ring-1 ring-slate-200 sm:text-xs"
            >
              <span className="sm:hidden">🚗 上門</span>
              <span className="hidden sm:inline">🚗 保險・Call車・上門</span>
            </Link>
            <Link
              href="/adopt"
              className="inline-flex items-center justify-center whitespace-nowrap rounded-full bg-slate-100 px-1.5 py-1.5 text-[11px] font-bold text-slate-700 shadow-sm ring-1 ring-slate-200 sm:text-xs"
            >
              <span className="sm:hidden">❤️ 領養</span>
              <span className="hidden sm:inline">❤️ 寵物領養</span>
            </Link>
            <Link
              href="/shop"
              className="inline-flex items-center justify-center whitespace-nowrap rounded-full bg-slate-100 px-1.5 py-1.5 text-[11px] font-bold text-slate-700 shadow-sm ring-1 ring-slate-200 sm:text-xs"
            >
              <span className="sm:hidden">🛍️ 市集</span>
              <span className="hidden sm:inline">🛍️ 寵物市集</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Breadcrumb */}
        <nav className="mb-4 flex flex-wrap items-center gap-1.5 text-xs font-bold text-slate-500">
          <Link href="/?mode=life" className="hover:text-emerald-700">
            🐾 香港寵物指南
          </Link>
          <span>/</span>
          <span>
            {place.category_icon} {place.category_name}
          </span>
          <span>/</span>
          <span>{place.district}</span>
        </nav>

        <article className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
          <h1 className="text-2xl font-black leading-tight text-slate-900 sm:text-3xl">
            {place.name}
          </h1>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {featured ? (
              <span className="rounded-full bg-amber-400 px-3 py-1 text-xs font-black text-slate-950">
                👑 精選推薦商戶
              </span>
            ) : null}
            {claimed ? (
              <span className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-black text-white">
                ✅ 已認證商戶
              </span>
            ) : null}
            {meta.is24hEmergency ? (
              <span className="rounded-full bg-red-600 px-3 py-1 text-xs font-black text-white">
                🚑 24 小時急診服務
              </span>
            ) : null}
            {meta.isTemporarilyClosed ? (
              <span className="rounded-full bg-red-600 px-3 py-1 text-xs font-black text-white">
                🚧 暫時關閉
              </span>
            ) : meta.temporaryNotice ? (
              <span className="rounded-full bg-amber-500 px-3 py-1 text-xs font-black text-white">
                ⚠️ 特別通告
              </span>
            ) : null}
            {meta.rating != null ? (
              <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-black text-amber-800 ring-1 ring-amber-200">
                Google 評分 ⭐ {meta.rating.toFixed(1)}
                {meta.reviewCount != null ? ` · ${meta.reviewCount} 則` : ""}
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
              title="發現地址、營業時間、電話有誤或已結業？按此建議更正"
            >
              ✏️ 建議更正資料
            </button>
            {!claimed && !isPublicPark ? (
              <button
                type="button"
                onClick={() => {
                  setClaimOpen(true);
                  window.setTimeout(() => {
                    document.getElementById(`claim-page-section-${place.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
                  }, 60);
                }}
                className="inline-flex items-center gap-1 rounded-full bg-orange-500 px-3 py-1 text-xs font-black text-white shadow-sm transition hover:bg-orange-600"
                title="你是呢間商戶嘅店主或負責人？免費認領即可自助更新資料及回覆評論"
              >
                🏪 店主？免費認領
              </button>
            ) : null}
          </div>

          {(meta.isTemporarilyClosed || meta.temporaryNotice) ? (
            <div
              className={[
                "mt-5 rounded-2xl border p-4 shadow-sm",
                meta.isTemporarilyClosed
                  ? "border-red-200 bg-red-50 text-red-900"
                  : "border-amber-200 bg-amber-50 text-amber-950",
              ].join(" ")}
            >
              <div className="text-sm font-black">
                {meta.isTemporarilyClosed ? "🚧 暫時關閉 / 工程通知" : "⚠️ 特別開放 / 場地通告"}
              </div>
              {meta.temporaryNotice ? (
                <div className="mt-1 text-sm font-semibold leading-relaxed whitespace-pre-wrap">
                  {meta.temporaryNotice}
                </div>
              ) : (
                <div className="mt-1 text-xs font-semibold">
                  此場地目前暫時關閉，出發前請先查閱最新開放安排。
                </div>
              )}
            </div>
          ) : null}

          <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="space-y-4">
              <div className="space-y-3 rounded-2xl bg-slate-50 p-4 text-sm font-medium text-slate-800">
                <div>
                  <span className="font-black">🏷️ 分類：</span>
                  {place.category_icon} {place.category_name}
                  {place.subcategory_names.length > 0 ? ` · ${place.subcategory_names.join("、")}` : ""}
                </div>
                <div>
                  <span className="font-black">📍 詳細地址：</span>
                  {place.district} · {place.address}
                </div>
                {place.opening_hours ? (
                  <div>
                    <span className="font-black">⏰ 開放時間：</span>
                    {place.opening_hours.includes("|") ? (
                      <div className="mt-1.5 space-y-1 rounded-xl bg-white p-2.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200/70">
                        {place.opening_hours
                          .split("|")
                          .map((seg) => seg.trim())
                          .filter(Boolean)
                          .map((seg, i) => (
                            <div key={`${place.id}-hr-${i}`}>{seg}</div>
                          ))}
                      </div>
                    ) : (
                      place.opening_hours
                    )}
                  </div>
                ) : null}
                {meta.phone ? (
                  <div>
                    <span className="font-black">📞 電話：</span>
                    <a
                      href={telHref}
                      onClick={() => trackGuidePlaceEvent(place.id, "call")}
                      className="font-black text-emerald-700 underline"
                    >
                      {meta.phone}
                    </a>
                  </div>
                ) : null}
              </div>

              {place.promo_title ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4">
                  <div className="text-xs font-black text-amber-900">🎁 日日寵會員專屬優惠</div>
                  <div className="mt-1 text-base font-black text-slate-900">{place.promo_title}</div>
                  {place.promo_description ? (
                    <div className="mt-1 text-xs font-semibold text-slate-700">
                      {place.promo_description}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {meta.editorialSummary ? (
                <div className="rounded-2xl bg-amber-50/85 p-4 text-sm font-semibold leading-relaxed text-slate-800 ring-1 ring-amber-200 shadow-sm">
                  <div className="mb-1.5 text-xs font-black text-amber-900">
                    {place.category_name.includes("商場")
                      ? "🛍️ 寵物入場守則與簡介"
                      : place.category_name.includes("公園")
                        ? "🌳 場地特色與使用須知"
                        : place.category_name.includes("酒店") || place.category_name.includes("泳池")
                          ? "✨ 設施特色與收費參考"
                          : "📝 場地簡介"}
                  </div>
                  {meta.editorialSummary}
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <a
                  href={googleMapsHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackGuidePlaceEvent(place.id, "navigate")}
                  className="flex items-center justify-center gap-2 rounded-2xl bg-orange-600 px-4 py-3.5 text-sm font-black text-white shadow-sm hover:bg-orange-700"
                >
                  🧭 Google Maps 導航
                </a>
                {telHref ? (
                  <a
                    href={telHref}
                    onClick={() => trackGuidePlaceEvent(place.id, "call")}
                    className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3.5 text-sm font-black text-white shadow-sm hover:bg-emerald-700"
                  >
                    📞 致電查詢
                  </a>
                ) : null}
                {meta.bookingUrl ? (
                  <a
                    href={meta.bookingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackGuidePlaceEvent(place.id, "booking")}
                    className="flex items-center justify-center gap-2 rounded-2xl bg-sky-600 px-4 py-3.5 text-sm font-black text-white shadow-sm hover:bg-sky-700"
                  >
                    📅 網上預約
                  </a>
                ) : null}
                {meta.website ? (
                  <a
                    href={meta.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackGuidePlaceEvent(place.id, "website")}
                    className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-sm font-black text-slate-800 hover:bg-slate-50"
                  >
                    🌐 官方網站
                  </a>
                ) : null}
              </div>
            </div>

            <div>
              {primaryImage ? (
                <div className="space-y-2.5">
                  <div className="overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-black/5">
                    <img
                      src={primaryImage}
                      alt={place.name}
                      className="aspect-[4/3] w-full object-cover"
                    />
                  </div>
                  {place.image_urls.length > 1 ? (
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {place.image_urls.map((img, idx) => (
                        <button
                          key={img}
                          type="button"
                          onClick={() => setSelectedImg(idx)}
                          className={[
                            "h-16 w-20 shrink-0 overflow-hidden rounded-xl ring-2 transition",
                            idx === selectedImg ? "ring-orange-500" : "ring-transparent opacity-75 hover:opacity-100",
                          ].join(" ")}
                        >
                          <img src={img} alt="" className="h-full w-full object-cover" />
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="flex aspect-[4/3] w-full items-center justify-center rounded-2xl bg-slate-100 text-sm font-bold text-slate-400">
                  暫無相片
                </div>
              )}
            </div>
          </div>

          <GuidePlaceShopSection
            placeId={place.id}
            placeName={place.name}
            planTier={place.plan_tier}
            fallbackPhone={meta.phone}
          />

          <GuidePlaceReviewsSection
            placeId={place.id}
            placeName={place.name}
            googleMapsHref={googleMapsHref}
            googleRating={meta.rating}
            googleReviewCount={meta.reviewCount}
            onSummaryChange={setPlatformSummary}
          />

          <GuideSubmissionModal
            open={correctionOpen}
            onClose={() => setCorrectionOpen(false)}
            initialMode="correction"
            placeId={place.id}
            placeName={place.name}
          />

          {!claimed && !isPublicPark ? (
            <section
              id={`claim-page-section-${place.id}`}
              className="mt-6 rounded-3xl border border-amber-200/90 bg-gradient-to-r from-amber-50 via-orange-50/60 to-amber-50/30 p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-black text-amber-900 ring-1 ring-amber-300/70">
                    🏪 商戶合作專區
                  </span>
                  <div className="mt-1.5 text-sm font-black text-slate-900">
                    你是「{place.name}」負責人？
                  </div>
                  <div className="mt-1 text-xs font-semibold leading-relaxed text-slate-600">
                    免費認領商戶帳號，自助更新資料、上架 E-Shop 商品套餐、發布會員專屬優惠，並以官方名義回覆家長評論。
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setClaimOpen((prev) => !prev)}
                  className="shrink-0 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-black text-white shadow-sm transition hover:bg-slate-800"
                >
                  {claimOpen ? "收起申請表" : "申請免費認領 →"}
                </button>
              </div>

              {claimOpen ? (
                <form
                  onSubmit={(e) => void handleSubmitClaim(e)}
                  className="mt-4 space-y-3 border-t border-amber-200/70 pt-4"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <input
                      required
                      value={claimName}
                      onChange={(e) => setClaimName(e.target.value)}
                      placeholder="聯絡人姓名 *"
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                    />
                    <input
                      required
                      value={claimPhone}
                      onChange={(e) => setClaimPhone(e.target.value)}
                      placeholder="商戶聯絡電話 *"
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                    />
                    <input
                      required
                      type="email"
                      value={claimEmail}
                      onChange={(e) => setClaimEmail(e.target.value)}
                      placeholder="商戶電郵 *"
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                    />
                  </div>
                  <textarea
                    value={claimNote}
                    onChange={(e) => setClaimNote(e.target.value)}
                    rows={2}
                    placeholder="補充證明（例如：商戶商業登記名、官方 Facebook / IG 或聯絡方式，方便管理員快速核實）"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                  />
                  {claimFeedback ? (
                    <div
                      className={[
                        "rounded-xl px-3 py-2 text-xs font-bold ring-1",
                        claimFeedback.tone === "success"
                          ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                          : "bg-red-50 text-red-700 ring-red-200",
                      ].join(" ")}
                    >
                      {claimFeedback.text}
                    </div>
                  ) : null}
                  <div className="flex justify-end gap-2">
                    <Link
                      href="/"
                      className="rounded-xl bg-white px-3 py-2 text-xs font-black text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
                    >
                      尚未登入？去首頁登入
                    </Link>
                    <button
                      type="submit"
                      disabled={submittingClaim}
                      className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      {submittingClaim ? "提交中…" : "提交認領申請"}
                    </button>
                  </div>
                </form>
              ) : null}
            </section>
          ) : null}
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}
