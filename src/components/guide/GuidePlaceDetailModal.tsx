"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import GuidePlaceReviewsSection from "@/components/guide/GuidePlaceReviewsSection";
import GuidePlaceShopSection from "@/components/guide/GuidePlaceShopSection";
import GuideSubmissionModal from "@/components/guide/GuideSubmissionModal";
import MerchantClaimSection from "@/components/guide/MerchantClaimSection";
import StartPmButton from "@/components/pm/StartPmButton";
import { trackGuidePlaceEvent } from "@/lib/analytics/track-place";
import { shareWithNativeFallback } from "@/lib/share/native-share";
import {
  buildGoogleMapsPlaceUrl,
  buildTelHref,
  formatDistanceMeters,
  isActiveFeaturedPlace,
  type LifeGuideItem,
} from "@/lib/pets/guide-utils";

type GuidePlaceDetailModalProps = {
  place: LifeGuideItem | null;
  hasMyLocation: boolean;
  onClose: () => void;
  onRequestLogin?: () => void;
};

/**
 * Detail modal for a Hong Kong Pet Guide place, displaying full metadata, actions, photo gallery, and reviews.
 */
export default function GuidePlaceDetailModal({
  place,
  hasMyLocation,
  onClose,
  onRequestLogin,
}: GuidePlaceDetailModalProps) {
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [shareCopied, setShareCopied] = useState(false);
  const [platformSummary, setPlatformSummary] = useState<{ count: number; averageRating: number | null } | null>(null);
  const [claimOpen, setClaimOpen] = useState(false);
  const [claimName, setClaimName] = useState("");
  const [claimPhone, setClaimPhone] = useState("");
  const [claimEmail, setClaimEmail] = useState("");
  const [claimNote, setClaimNote] = useState("");
  const [submittingClaim, setSubmittingClaim] = useState(false);
  const [claimFeedback, setClaimFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [correctionOpen, setCorrectionOpen] = useState(false);

  useEffect(() => {
    if (place?.id) {
      trackGuidePlaceEvent(place.id, "view");
    }
  }, [place?.id]);

  if (!place) return null;

  const featured = isActiveFeaturedPlace(place);
  const claimed = place.business_status === "claimed";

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
          placeId: place.id,
          applicantName: claimName,
          applicantPhone: claimPhone,
          applicantEmail: claimEmail,
          businessProofNote: claimNote,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; refCode?: string; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "提交認領申請失敗");
      const refText = json.refCode ? `（申請編號：${json.refCode}）` : "";
      setClaimFeedback({
        tone: "success",
        text: `✅ 已收到你的商戶認領申請${refText}！管理員一般會於 1–2 個工作天內核實並透過 WhatsApp／電郵通知；批核後，你直接用剛才填寫嘅電郵或 Google 帳號登入「🏪 商戶中心」即可管理店舖資料及回覆評論。`,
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

  const meta = place.parsedMetadata;
  const isPublicPark = /公園|草地|休憩/.test(place.category_name);
  const telHref = buildTelHref(meta.phone);
  const googleMapsHref = buildGoogleMapsPlaceUrl(place);
  const imageUrls =
    Array.isArray(place.image_urls) && place.image_urls.length > 0
      ? place.image_urls
      : place.image_url
        ? [place.image_url]
        : [];
  const safeSelectedIndex = imageUrls.length === 0 ? 0 : Math.min(selectedImageIndex, imageUrls.length - 1);
  const primaryImageUrl = imageUrls[safeSelectedIndex] ?? "";

  return (
    <div
      className="fixed inset-0 z-[1550] bg-black/50 backdrop-blur-sm"
      onClick={onClose}
    >
      <div className="flex min-h-full items-end justify-center p-0 sm:items-center sm:p-6">
        <div
          className="relative z-50 mx-auto flex w-full max-h-[85vh] md:max-h-[90vh] flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl transition-transform duration-300 md:max-w-5xl md:rounded-3xl"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Mobile compact header bar (md:hidden) */}
          <div className="shrink-0 border-b border-gray-100 bg-white py-2.5 md:hidden">
            <div className="flex items-center justify-between gap-3 px-4">
              <div className="min-w-0 truncate text-base font-black text-gray-900">
                {place.category_icon} {place.title}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="關閉彈窗"
                className="shrink-0 rounded-full p-2 text-gray-500 transition-colors hover:bg-slate-100 hover:text-gray-800"
              >
                <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>
          </div>

          {/* Desktop original header bar (hidden md:block) */}
          <div className="hidden shrink-0 border-b border-gray-100 bg-white pb-3 pt-5 md:block">
            <div className="flex items-start justify-between gap-4 px-6">
              <div className="min-w-0 pr-6">
                <div className="text-[2.1rem] font-black leading-tight text-gray-900">
                  {place.title}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {featured ? (
                    <span className="rounded-full bg-amber-400 px-3 py-1 text-xs font-black text-slate-950 shadow-sm">
                      👑 精選推薦商戶
                    </span>
                  ) : null}
                  {claimed ? (
                    <span className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-black text-white shadow-sm">
                      ✅ 已認證商戶
                    </span>
                  ) : null}
                  {meta.is24hEmergency ? (
                    <span className="rounded-full bg-red-600 px-3 py-1 text-xs font-black text-white shadow-sm">
                      🚑 24 小時急症服務
                    </span>
                  ) : null}
                  {meta.isTemporarilyClosed ? (
                    <span className="rounded-full bg-red-600 px-3 py-1 text-xs font-black text-white shadow-sm">
                      🚧 暫時關閉
                    </span>
                  ) : meta.temporaryNotice ? (
                    <span className="rounded-full bg-amber-500 px-3 py-1 text-xs font-black text-white shadow-sm">
                      ⚠️ 特別通告
                    </span>
                  ) : null}
                  {meta.rating != null ? (
                    <a
                      href={googleMapsHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-full bg-amber-50 px-3 py-1 text-xs font-black text-amber-800 ring-1 ring-amber-200 transition hover:bg-amber-100"
                    >
                      Google 評分 ⭐ {meta.rating.toFixed(1)}
                      {meta.reviewCount != null ? ` · ${meta.reviewCount} 則` : ""}
                    </a>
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
                  {!isPublicPark ? (
                    <button
                      type="button"
                      onClick={() => {
                        setClaimOpen(true);
                        window.setTimeout(() => {
                          document.getElementById(`claim-section-${place.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
                        }, 60);
                      }}
                      className={
                        claimed
                          ? "inline-flex items-center gap-1 rounded-full bg-rose-50 px-3 py-1 text-xs font-black text-rose-700 ring-1 ring-rose-200 transition hover:bg-rose-100"
                          : "inline-flex items-center gap-1 rounded-full bg-orange-500 px-3 py-1 text-xs font-black text-white shadow-sm transition hover:bg-orange-600"
                      }
                      title={
                        claimed
                          ? "如懷疑貴店已被他人冒認認領，按此提交證明申請奪回管理權"
                          : "你是呢間商戶嘅店主或負責人？免費認領即可自助更新資料及回覆評論"
                      }
                    >
                      {claimed ? "🚨 申訴／奪回認領" : "🏪 店主？免費認領"}
                    </button>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="關閉彈窗"
                className="shrink-0 p-2 text-gray-500 transition-colors hover:text-gray-800"
              >
                <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {/* Mobile-only Hero Photo at the very top (only when place has photo; uncropped object-contain + blurred backdrop) */}
            {primaryImageUrl ? (
              <div className="bg-slate-900/5 md:hidden">
                <div className="relative flex h-[280px] max-h-[44vh] w-full items-center justify-center overflow-hidden sm:h-[340px]">
                  <img
                    src={primaryImageUrl}
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-55 blur-xl"
                  />
                  <img
                    src={primaryImageUrl}
                    alt={place.title}
                    className="relative z-10 h-full w-full object-contain"
                  />
                </div>
                {imageUrls.length > 1 ? (
                  <div className="flex gap-2 overflow-x-auto border-b border-slate-100 bg-white px-4 py-2.5">
                    {imageUrls.map((url, index) => (
                      <button
                        key={`${place.id}-mobile-gallery-${index}`}
                        type="button"
                        onClick={() => setSelectedImageIndex(index)}
                        className={[
                          "h-14 w-16 shrink-0 overflow-hidden rounded-xl border bg-slate-50 transition",
                          safeSelectedIndex === index
                            ? "border-emerald-500 ring-2 ring-emerald-200"
                            : "border-slate-200 opacity-75 hover:opacity-100",
                        ].join(" ")}
                        aria-label={`查看第 ${index + 1} 張相片`}
                        aria-pressed={safeSelectedIndex === index}
                      >
                        <img
                          src={url}
                          alt={`${place.title} 相片 ${index + 1}`}
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="px-4 pb-10 pt-4 md:px-6 md:pt-5">
              {/* Mobile-only title + badges below photo */}
              <div className="mb-4 md:hidden">
                <div className="text-2xl font-black leading-tight text-gray-900 sm:text-3xl">
                  {place.title}
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {featured ? (
                    <span className="rounded-full bg-amber-400 px-3 py-1 text-xs font-black text-slate-950 shadow-sm">
                      👑 精選推薦商戶
                    </span>
                  ) : null}
                  {claimed ? (
                    <span className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-black text-white shadow-sm">
                      ✅ 已認證商戶
                    </span>
                  ) : null}
                  {meta.is24hEmergency ? (
                    <span className="rounded-full bg-red-600 px-3 py-1 text-xs font-black text-white shadow-sm">
                      🚑 24 小時急症服務
                    </span>
                  ) : null}
                  {meta.isTemporarilyClosed ? (
                    <span className="rounded-full bg-red-600 px-3 py-1 text-xs font-black text-white shadow-sm">
                      🚧 暫時關閉
                    </span>
                  ) : meta.temporaryNotice ? (
                    <span className="rounded-full bg-amber-500 px-3 py-1 text-xs font-black text-white shadow-sm">
                      ⚠️ 特別通告
                    </span>
                  ) : null}
                  {meta.rating != null ? (
                    <a
                      href={googleMapsHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-full bg-amber-50 px-3 py-1 text-xs font-black text-amber-800 ring-1 ring-amber-200 transition hover:bg-amber-100"
                    >
                      Google 評分 ⭐ {meta.rating.toFixed(1)}
                      {meta.reviewCount != null ? ` · ${meta.reviewCount} 則` : ""}
                    </a>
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
                  {!isPublicPark ? (
                    <button
                      type="button"
                      onClick={() => {
                        setClaimOpen(true);
                        window.setTimeout(() => {
                          document.getElementById(`claim-section-${place.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
                        }, 60);
                      }}
                      className={
                        claimed
                          ? "inline-flex items-center gap-1 rounded-full bg-rose-50 px-3 py-1 text-xs font-black text-rose-700 ring-1 ring-rose-200 transition hover:bg-rose-100"
                          : "inline-flex items-center gap-1 rounded-full bg-orange-500 px-3 py-1 text-xs font-black text-white shadow-sm transition hover:bg-orange-600"
                      }
                      title={
                        claimed
                          ? "如懷疑貴店已被他人冒認認領，按此提交證明申請奪回管理權"
                          : "你是呢間商戶嘅店主或負責人？免費認領即可自助更新資料及回覆評論"
                      }
                    >
                      {claimed ? "🚨 申訴／奪回認領" : "🏪 店主？免費認領"}
                    </button>
                  ) : null}
                </div>
              </div>

              {(meta.isTemporarilyClosed || meta.temporaryNotice) ? (
                <div
                  className={[
                    "mb-5 rounded-2xl border p-4 shadow-sm",
                    meta.isTemporarilyClosed
                      ? "border-red-200 bg-red-50 text-red-900"
                      : "border-amber-200 bg-amber-50 text-amber-950",
                  ].join(" ")}
                >
                  <div className="text-sm font-black">
                    {meta.isTemporarilyClosed
                      ? "🚧 暫時關閉 / 工程通知"
                      : "⚠️ 特別開放 / 場地通告"}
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
              <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-2">
                <div className="space-y-4">
                  <div className="space-y-3 rounded-2xl bg-slate-50 p-4">
                    <div className="text-base font-medium text-slate-800">
                      <span className="font-black">🏷️ 分類：</span>
                      {place.category_icon} {place.category_name} ·{" "}
                      {(place.subcategory_names.length > 0
                        ? place.subcategory_names
                        : [place.subcategory_name]
                      ).join(" / ")}
                    </div>
                    <div className="text-base font-medium text-slate-800">
                      <span className="font-black">📍 詳細地址：</span>
                      {place.address}
                    </div>
                    <div className="text-base font-medium text-slate-800">
                      <span className="font-black">📏 距離：</span>
                      {hasMyLocation && place.position
                        ? formatDistanceMeters(place.distance_meters ?? null) || "—"
                        : "允許定位以顯示距離"}
                    </div>
                    <div className="text-base font-medium text-slate-800">
                      <span className="font-black">⏰ 開放時間：</span>
                      {place.opening_hours?.trim() ? (
                        place.opening_hours.includes("|") ? (
                          <div className="mt-1.5 space-y-1 rounded-xl bg-white/80 p-2.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200/70">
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
                        )
                      ) : (
                        "營業時間待補"
                      )}
                    </div>
                    {meta.phone ? (
                      <div className="text-base font-medium text-slate-800">
                        <span className="font-black">📞 電話：</span>
                        <a href={telHref} className="font-black text-emerald-700 underline underline-offset-2">
                          {meta.phone}
                        </a>
                      </div>
                    ) : null}
                    {meta.petTypesSupported.length > 0 ? (
                      <div className="text-base font-medium text-slate-800">
                        <span className="font-black">🐾 服務動物：</span>
                        {meta.petTypesSupported.join("、")}
                      </div>
                    ) : null}
                  </div>

                  {(place.promo_title || place.promo_description) ? (
                    <div className="rounded-2xl border border-amber-300 bg-gradient-to-r from-amber-50 to-orange-50 p-4 shadow-sm">
                      <div className="text-xs font-black text-amber-800">🎁 日日寵會員專屬優惠</div>
                      {place.promo_title ? (
                        <div className="mt-1 text-base font-black text-slate-900">{place.promo_title}</div>
                      ) : null}
                      {place.promo_description ? (
                        <div className="mt-1 text-xs font-semibold leading-relaxed text-slate-700">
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

                  {meta.specialistServices.length > 0 ? (
                    <div className="rounded-2xl bg-sky-50/70 p-4 ring-1 ring-sky-200/70">
                      <div className="mb-2 text-sm font-bold text-slate-700">🩺 專科 / 特別服務</div>
                      <div className="flex flex-wrap gap-2">
                        {meta.specialistServices.map((service) => (
                          <span
                            key={`${place.id}-service-${service}`}
                            className="rounded-full bg-white px-3 py-1.5 text-xs font-black text-sky-800 ring-1 ring-sky-200"
                          >
                            {service}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="rounded-2xl bg-gray-50 p-4 text-lg font-medium leading-relaxed text-gray-700">
                    <div className="mb-2 text-sm font-bold text-slate-600">🏷️ 設施標籤</div>
                    <div className="flex flex-wrap gap-2">
                      {place.featureBadges.length > 0 || meta.facilityLabels.length > 0 ? (
                        <>
                          {place.featureBadges.map((badge) => (
                            <span
                              key={`${place.id}-detail-${badge.key}`}
                              className={`rounded-full px-3 py-2 text-sm font-black ring-1 ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          ))}
                          {meta.facilityLabels.map((label) => (
                            <span
                              key={`${place.id}-fac-${label}`}
                              className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-black text-emerald-900 ring-1 ring-emerald-200"
                            >
                              {label}
                            </span>
                          ))}
                        </>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-3 py-2 text-sm font-black text-slate-500 ring-1 ring-slate-200">
                          暫未提供設施標籤
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {place.merchant_id ? (
                      <StartPmButton
                        sourceType="merchant_product"
                        sourceId={place.id}
                        sourceTitle={place.name}
                        sourceUrl={`/guide/${place.id}`}
                        ownerUserId={place.merchant_id}
                        ownerLabel={place.name}
                        buttonLabel="💬 站內訊息聯絡商戶"
                        className="flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-sky-600 px-4 py-3.5 text-sm font-black text-white shadow-sm transition hover:bg-sky-700 sm:col-span-2"
                      />
                    ) : null}
                    <a
                      href={googleMapsHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => trackGuidePlaceEvent(place.id, "navigate")}
                      className="flex items-center justify-center gap-2 rounded-2xl bg-orange-600 px-4 py-3.5 text-sm font-black text-white shadow-sm transition hover:bg-orange-700"
                    >
                      🧭 Google Maps 導航
                    </a>
                    {telHref ? (
                      <a
                        href={telHref}
                        onClick={() => trackGuidePlaceEvent(place.id, "call")}
                        className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3.5 text-sm font-black text-white shadow-sm transition hover:bg-emerald-700"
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
                        className="flex items-center justify-center gap-2 rounded-2xl bg-sky-600 px-4 py-3.5 text-sm font-black text-white shadow-sm transition hover:bg-sky-700"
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
                        className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-sm font-black text-slate-800 shadow-sm transition hover:bg-slate-50"
                      >
                        🌐 官方網站
                      </a>
                    ) : null}
                    <button
                      type="button"
                      onClick={async () => {
                        const origin =
                          typeof window !== "undefined" ? window.location.origin : "https://www.daydaypethk.com";
                        const res = await shareWithNativeFallback({
                          title: place.title,
                          text: `${place.title}｜日日寵 DayDayPet`,
                          url: `${origin}/guide/${encodeURIComponent(place.id)}`,
                        });
                        if (res === "copied") {
                          setShareCopied(true);
                          window.setTimeout(() => setShareCopied(false), 2400);
                        }
                      }}
                      className="flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-black text-slate-800 shadow-sm transition hover:bg-slate-50"
                    >
                      {shareCopied ? "✅ 已複製連結" : "📤 分享商戶"}
                    </button>
                    <Link
                      href={`/guide/${encodeURIComponent(place.id)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-black text-slate-700 transition hover:bg-slate-100"
                    >
                      🔗 開啟完整專頁 ↗
                    </Link>
                  </div>
                  {!claimed && !isPublicPark ? (
                    <div className="rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold leading-relaxed text-slate-600">
                      ℹ️ 資料由公開來源整理，如有錯誤或想下架，請聯絡我們：{" "}
                      <a
                        href={`https://wa.me/85293597785?text=${encodeURIComponent(`你好，我係「${place.title}」負責人，想查詢資料更正或下架事宜。`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-black text-emerald-700 underline"
                      >
                        WhatsApp 9359 7785
                      </a>{" "}
                      /{" "}
                      <a href="mailto:info@daydaypethk.com" className="font-black text-emerald-700 underline">
                        info@daydaypethk.com
                      </a>
                    </div>
                  ) : null}
                  <GuideSubmissionModal
                    open={correctionOpen}
                    onClose={() => setCorrectionOpen(false)}
                    initialMode="correction"
                    placeId={place.id}
                    placeName={place.title}
                  />
                </div>

                {/* Desktop original right-column photo gallery (hidden on mobile where photo is at top) */}
                <div className="hidden md:block">
                  {primaryImageUrl ? (
                    <div className="space-y-3">
                      <div className="relative overflow-hidden rounded-2xl bg-slate-100 shadow-sm ring-1 ring-black/5">
                        <img
                          src={primaryImageUrl}
                          alt={place.title}
                          className="aspect-square w-full object-cover"
                          loading="lazy"
                        />
                      </div>
                      {imageUrls.length > 1 ? (
                        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm ring-1 ring-black/5">
                          <div className="mb-2 text-xs font-black text-slate-500">相片集</div>
                          <div className="grid grid-cols-4 gap-2">
                            {imageUrls.map((url, index) => (
                              <button
                                key={`${place.id}-desktop-gallery-${index}`}
                                type="button"
                                onClick={() => setSelectedImageIndex(index)}
                                className={[
                                  "overflow-hidden rounded-xl border bg-slate-50 transition",
                                  safeSelectedIndex === index
                                    ? "border-emerald-500 ring-2 ring-emerald-200"
                                    : "border-slate-200 hover:border-slate-300",
                                ].join(" ")}
                                aria-label={`查看第 ${index + 1} 張相片`}
                                aria-pressed={safeSelectedIndex === index}
                              >
                                <img
                                  src={url}
                                  alt={`${place.title} 相片 ${index + 1}`}
                                  className="aspect-square w-full object-cover"
                                  loading="lazy"
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div className="flex aspect-square w-full items-center justify-center rounded-2xl bg-slate-100 text-sm font-semibold text-slate-500 shadow-sm ring-1 ring-black/5">
                      暫無相片
                    </div>
                  )}
                </div>
              </div>

              <GuidePlaceShopSection
                placeId={place.id}
                placeName={place.title}
                planTier={place.plan_tier}
                fallbackPhone={meta.phone}
              />

              <GuidePlaceReviewsSection
                placeId={place.id}
                placeName={place.title}
                googleMapsHref={googleMapsHref}
                googleRating={meta.rating}
                googleReviewCount={meta.reviewCount}
                onRequestLogin={onRequestLogin}
                onSummaryChange={setPlatformSummary}
              />

              {!isPublicPark ? (
                <MerchantClaimSection
                  sectionId={`claim-section-${place.id}`}
                  placeId={place.id}
                  placeName={place.title}
                  claimed={claimed}
                  open={claimOpen}
                  onToggleOpen={() => setClaimOpen((prev) => !prev)}
                />
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
