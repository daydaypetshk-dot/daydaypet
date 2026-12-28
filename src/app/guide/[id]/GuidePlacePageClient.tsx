"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import GuidePlaceReviewsSection from "@/components/guide/GuidePlaceReviewsSection";
import GuidePlaceShopSection from "@/components/guide/GuidePlaceShopSection";
import GuideSubmissionModal from "@/components/guide/GuideSubmissionModal";
import MerchantClaimSection from "@/components/guide/MerchantClaimSection";
import StartPmButton from "@/components/pm/StartPmButton";
import { trackGuidePlaceEvent } from "@/lib/analytics/track-place";
import {
  buildGoogleMapsPlaceUrl,
  buildTelHref,
  type GuidePlaceMetadata,
} from "@/lib/pets/guide-utils";
import { SiteFooter } from "@/components/SiteFooterNotice";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";
import { shareWithNativeFallback } from "@/lib/share/native-share";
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
      const json = (await res.json().catch(() => null)) as { ok?: boolean; refCode?: string; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "提交認領申請失敗");
      const refText = json.refCode ? `（申請編號：${json.refCode}）` : "";
      setClaimFeedback({
        tone: "success",
        text: `✅ 已收到你的商戶認領申請${refText}！管理員一般會於 1–2 個工作天內核實並透過 WhatsApp／電郵通知；批核後，你直接用剛才填寫嘅電郵或 Google 帳號登入「🏪 商戶中心」即可管理資料、上架 E-Shop 及回覆評論。`,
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

  const isExoticVet =
    /珍禽異獸|異寵|非貓犬/.test(
      `${place.category_name} ${place.subcategory_names.join(" ")} ${place.name}`,
    );

  const handleCopyShare = async () => {
    const result = await shareWithNativeFallback({
      title: place.name,
      text: `${place.name}｜日日寵 DayDayPet`,
      url: window.location.href,
    });
    if (result === "copied") {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFDF9] text-slate-900">
      <UnifiedSiteHeader activeNav="life" />

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Breadcrumb + Share */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <nav className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-slate-500">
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
          <button
            type="button"
            onClick={() => void handleCopyShare()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl bg-white px-4 py-2 text-sm font-black text-slate-800 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50"
          >
            {copied ? "✅ 已複製連結" : "📤 分享專頁"}
          </button>
        </div>

        <article className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          {/* Mobile-only Hero Photo at the very top (only when place has photo; uncropped object-contain + blurred backdrop) */}
          {primaryImage ? (
            <div className="bg-slate-900/5 md:hidden">
              <div className="relative flex h-[280px] max-h-[48vh] w-full items-center justify-center overflow-hidden sm:h-[340px]">
                <img
                  src={primaryImage}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-55 blur-xl"
                />
                <img
                  src={primaryImage}
                  alt={place.name}
                  className="relative z-10 h-full w-full object-contain"
                />
              </div>
              {place.image_urls.length > 1 ? (
                <div className="flex gap-2 overflow-x-auto border-b border-slate-100 bg-white px-5 py-3">
                  {place.image_urls.map((img, idx) => (
                    <button
                      key={`mobile-${img}`}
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
              {!claimed && !isPublicPark ? (
                <div className="border-b border-slate-100 bg-white px-5 py-2 text-[11px] font-medium text-slate-500">
                  相片整理自公開來源；商戶如欲更換或刪除相片，歡迎 WhatsApp 9359 7785 聯絡我們。
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="p-5 sm:p-8">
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
                🚑 24 小時急症服務
              </span>
            ) : null}
            {meta.nightEmergencyHours ? (
              <span className="rounded-full bg-indigo-600 px-3 py-1 text-xs font-black text-white">
                🌙 夜間急診（{meta.nightEmergencyHours}）
              </span>
            ) : null}
            {meta.hospitalizationCare ? (
              <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-black text-sky-900 ring-1 ring-sky-200">
                🏥 24小時住院醫護（非24小時門診）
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
                    document.getElementById(`claim-page-section-${place.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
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
                    <span className="font-black">
                      {place.category_name.includes("獸醫") ? "📞 診所電話：" : "📞 店舖電話："}
                    </span>
                    <a
                      href={telHref}
                      onClick={() => trackGuidePlaceEvent(place.id, "call")}
                      className="font-black text-emerald-700 underline"
                    >
                      {meta.phone}
                    </a>
                  </div>
                ) : null}
                {meta.clinicWhatsapp ? (
                  <div>
                    <span className="font-black">
                      {place.category_name.includes("獸醫") ? "💬 診所 WhatsApp：" : "💬 店舖 WhatsApp："}
                    </span>
                    <a
                      href={`https://wa.me/${
                        meta.clinicWhatsapp.replace(/\D/g, "").length === 8
                          ? `852${meta.clinicWhatsapp.replace(/\D/g, "")}`
                          : meta.clinicWhatsapp.replace(/\D/g, "")
                      }`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-black text-emerald-700 underline"
                    >
                      {meta.clinicWhatsapp}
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

              {meta.facilityLabels.length > 0 ? (
                <div className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200/80">
                  <div className="mb-2.5 text-sm font-black text-slate-700">🏷️ 設施標籤</div>
                  <div className="flex flex-wrap gap-2">
                    {meta.facilityLabels.map((label) => (
                      <span
                        key={`${place.id}-page-fac-${label}`}
                        className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-black text-emerald-900 ring-1 ring-emerald-200"
                      >
                        {label}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}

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
                    className="flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-sky-600 px-4 py-3.5 text-sm font-black text-white shadow-sm hover:bg-sky-700 sm:col-span-2"
                  />
                ) : null}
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

              {isExoticVet ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs font-bold leading-relaxed text-amber-950">
                  🩺 溫馨提示：各診所應診動物類別及當值安排或有更新，<strong>去之前請先致電確認當日有冇獸醫睇你嗰類動物</strong>。
                </div>
              ) : null}

              {!claimed && !isPublicPark ? (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold leading-relaxed text-slate-600">
                  ℹ️ 資料由公開來源整理，如有錯誤或想下架，請聯絡我們：{" "}
                  <a
                    href={`https://wa.me/85293597785?text=${encodeURIComponent(`你好，我係「${place.name}」負責人，想查詢資料更正或下架事宜。`)}`}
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

            {/* Desktop original right-column photo gallery (hidden on mobile where photo is at top) */}
            <div className="hidden md:block">
              {primaryImage ? (
                <div className="space-y-2.5">
                  <div className="overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-black/5">
                    <img
                      src={primaryImage}
                      alt={place.name}
                      className="aspect-[4/3] w-full object-cover"
                    />
                  </div>
                  {!claimed && !isPublicPark ? (
                    <div className="text-[11px] font-medium text-slate-500">
                      相片整理自公開來源；商戶如欲更換或刪除相片，歡迎 WhatsApp 9359 7785 聯絡我們。
                    </div>
                  ) : null}
                  {place.image_urls.length > 1 ? (
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {place.image_urls.map((img, idx) => (
                        <button
                          key={`desktop-${img}`}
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

          {!isPublicPark ? (
            <MerchantClaimSection
              sectionId={`claim-page-section-${place.id}`}
              placeId={place.id}
              placeName={place.name}
              claimed={claimed}
              open={claimOpen}
              onToggleOpen={() => setClaimOpen((prev) => !prev)}
            />
          ) : null}
          </div>
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}
