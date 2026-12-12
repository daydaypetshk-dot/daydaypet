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
          <div className="shrink-0 bg-white pb-3 border-b border-gray-100 pt-4 md:pt-5">
            <div className="px-4 md:px-6 flex items-start justify-between gap-4">
              <div className="min-w-0 pr-6">
                <div className="text-2xl sm:text-[2.1rem] font-black leading-tight text-gray-900">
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
                      🚑 24 小時急診服務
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
                  {!claimed && !isPublicPark ? (
                    <button
                      type="button"
                      onClick={() => {
                        setClaimOpen(true);
                        window.setTimeout(() => {
                          document.getElementById(`claim-section-${place.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
                        }, 60);
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-orange-500 px-3 py-1 text-xs font-black text-white shadow-sm transition hover:bg-orange-600"
                      title="你是呢間商戶嘅店主或負責人？免費認領即可自助更新資料及回覆評論"
                    >
                      🏪 店主？免費認領
                    </button>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="關閉彈窗"
                className="p-2 text-gray-500 hover:text-gray-800 transition-colors shrink-0"
              >
                <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto pt-4 md:pt-5">
            <div className="px-4 pb-10 md:px-6">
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
                      {place.featureBadges.length > 0 ? (
                        place.featureBadges.map((badge) => (
                          <span
                            key={`${place.id}-detail-${badge.key}`}
                            className={`rounded-full px-3 py-2 text-sm font-black ring-1 ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        ))
                      ) : (
                        <span className="rounded-full bg-slate-100 px-3 py-2 text-sm font-black text-slate-500 ring-1 ring-slate-200">
                          暫未提供設施標籤
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
                    <Link
                      href={`/guide/${encodeURIComponent(place.id)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-black text-slate-700 transition hover:bg-slate-100 sm:col-span-2"
                    >
                      🔗 開啟完整獨立專頁 / 分享連結 ↗
                    </Link>
                  </div>
                  <GuideSubmissionModal
                    open={correctionOpen}
                    onClose={() => setCorrectionOpen(false)}
                    initialMode="correction"
                    placeId={place.id}
                    placeName={place.title}
                  />
                </div>

                <div>
                  {primaryImageUrl ? (
                    <div className="space-y-3">
                      <div className="relative overflow-hidden rounded-2xl bg-slate-100 shadow-sm ring-1 ring-black/5">
                        <img
                          src={primaryImageUrl}
                          alt={place.title}
                          className="aspect-[4/3] w-full object-cover md:aspect-square"
                          loading="lazy"
                        />
                      </div>
                      {imageUrls.length > 1 ? (
                        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm ring-1 ring-black/5">
                          <div className="mb-2 text-xs font-black text-slate-500">相片集</div>
                          <div className="grid grid-cols-4 gap-2">
                            {imageUrls.map((url, index) => (
                              <button
                                key={`${place.id}-gallery-${index}`}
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
                    <div className="flex aspect-[4/3] w-full items-center justify-center rounded-2xl bg-slate-100 text-sm font-semibold text-slate-500 shadow-sm ring-1 ring-black/5 md:aspect-square">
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

              {!claimed && !isPublicPark ? (
                <section
                  id={`claim-section-${place.id}`}
                  className="mt-6 rounded-3xl border border-amber-200/90 bg-gradient-to-r from-amber-50 via-orange-50/60 to-amber-50/30 p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <span className="inline-flex items-center rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-black text-amber-900 ring-1 ring-amber-300/70">
                        🏪 商戶合作專區
                      </span>
                      <div className="mt-1.5 text-sm font-black text-slate-900">
                        你是「{place.title}」負責人？
                      </div>
                      <div className="mt-1 text-xs font-semibold leading-relaxed text-slate-600">
                        免開帳號、30 秒免費申請認領！批核後用同一電郵登入商戶中心即可自助更新資料、發布優惠及回覆評論。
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
                    <form onSubmit={(e) => void handleSubmitClaim(e)} className="mt-4 space-y-3 border-t border-slate-200 pt-4">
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
                        {onRequestLogin ? (
                          <button
                            type="button"
                            onClick={onRequestLogin}
                            className="rounded-xl bg-white px-3 py-2 text-xs font-black text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
                          >
                            尚未登入？先登入
                          </button>
                        ) : null}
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
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
