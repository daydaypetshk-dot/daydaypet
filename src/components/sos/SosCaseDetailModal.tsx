"use client";

import { useState } from "react";

import PhotoWatermarkOverlay from "@/components/PhotoWatermarkOverlay";
import StartPmButton from "@/components/pm/StartPmButton";
import { downloadStoryPng } from "@/components/PosterGenerator";
import { formatHongKongDateTime, type SosCase } from "@/components/sos/SosListPrimitives";
import SosCaseRetentionFooter from "@/components/sos/SosCaseRetentionFooter";
import SosOwnerClaimSection from "@/components/sos/SosOwnerClaimSection";
import { getContactActionTarget } from "@/lib/pets/contact-identity";
import { maskPhoneNumbersInText } from "@/lib/pets/phone-mask";
import { buildSosSocialPostCopy } from "@/lib/pets/social-copy";

type SosCaseDetailModalProps = {
  pet: SosCase | null;
  onClose: () => void;
  onOpenScamWarning: (href: string, kind: "whatsapp" | "tel") => void;
  onQuickDownloadPoster: () => void;
  isQuickDownloading: boolean;
  showToast: (msg: string, tone?: "error" | "success") => void;
  timelineReportOpen: boolean;
  timelineReportTime: string;
  timelineReportText: string;
  timelineReportPhone: string;
  timelineReportEmail: string;
  timelineReportImageUrl: string;
  isSubmittingTimelineReport: boolean;
  onOpenTimelineReport: () => void;
  onCloseTimelineReport: () => void;
  onChangeTimelineReportTime: (value: string) => void;
  onChangeTimelineReportText: (value: string) => void;
  onChangeTimelineReportPhone: (value: string) => void;
  onChangeTimelineReportEmail: (value: string) => void;
  onHandleTimelineImageFile: (file?: File) => void;
  onClearTimelineReportImage: () => void;
  onSubmitTimelineReport: () => void;
  formatTimelineTimeForDisplay: (raw: string) => string;
  onOpenTimelineLightbox: (url?: string | null) => void;
};

/**
 * Detail modal for an SOS lost/spotted/rescued pet case with direct contact, poster PDF, and live sighting timeline.
 */
export default function SosCaseDetailModal({
  pet,
  onClose,
  onOpenScamWarning,
  onQuickDownloadPoster,
  isQuickDownloading,
  showToast,
  timelineReportOpen,
  timelineReportTime,
  timelineReportText,
  timelineReportPhone,
  timelineReportEmail,
  timelineReportImageUrl,
  isSubmittingTimelineReport,
  onOpenTimelineReport,
  onCloseTimelineReport,
  onChangeTimelineReportTime,
  onChangeTimelineReportText,
  onChangeTimelineReportPhone,
  onChangeTimelineReportEmail,
  onHandleTimelineImageFile,
  onClearTimelineReportImage,
  onSubmitTimelineReport,
  formatTimelineTimeForDisplay,
  onOpenTimelineLightbox,
}: SosCaseDetailModalProps) {
  const [isDownloadingStory, setIsDownloadingStory] = useState(false);
  const [storyFeedback, setStoryFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  if (!pet) return null;

  const raw = String(pet.phone || "").trim();
  const cleanPhone = raw.replace(/[\s\-+()]/g, "");
  const digits = cleanPhone.replace(/\D/g, "");
  const telHref = digits
    ? digits.startsWith("852")
      ? `tel:+${digits}`
      : `tel:${digits}`
    : "";
  let formattedPhone = "";
  if (digits) {
    if (digits.startsWith("852")) {
      formattedPhone = digits;
    } else if (digits.length === 8) {
      formattedPhone = `852${digits}`;
    } else {
      formattedPhone = digits;
    }
  }
  const contactTarget = getContactActionTarget(pet.contactIdentityType);
  const originalPostUrl = String(pet.sourceUrl || "").trim();
  const hasOriginalPostUrl = /^https?:\/\//i.test(originalPostUrl);
  const currentCasePageUrl =
    typeof window !== "undefined"
      ? new URL(`/sos/${encodeURIComponent(pet.id)}`, window.location.origin).toString()
      : `/sos/${encodeURIComponent(pet.id)}`;
  const petTitle = String(pet.title || "").trim() || "尋寵案件";
  const petDistrict = String(pet.district || "").trim();
  const petLocation = String(pet.locationName || "").trim();
  const caseTitleLine = `🐾 案件名稱：${petTitle}`;
  const locationLine = `📍 地區/地點：${petDistrict ? `${petDistrict} ` : ""}${petLocation}`.trimEnd();
  const originalPostBlock = hasOriginalPostUrl
    ? `\n🧾 主 post / 原貼文連結：\n${originalPostUrl}\n`
    : "";
  const msg = [
    "你好，我在【日日寵 DayDayPet】看到你發布的尋寵案件：",
    caseTitleLine,
    locationLine + originalPostBlock,
    `🌐 平台案件連結：\n${currentCasePageUrl}`,
    "",
    "想向你查詢關於這隻毛孩的詳細情況，謝謝！",
  ].join("\n");
  const encodedMessage = encodeURIComponent(msg);
  const whatsappHref = formattedPhone
    ? `https://wa.me/${formattedPhone}?text=${encodedMessage}`
    : "";
  const sourceHref = String(pet.sourceUrl || "").trim();
  const canOpenSourceHref = /^https?:\/\//i.test(sourceHref);
  const isPublicRepost = /^repost_/i.test(String(pet.contactIdentityType || "").trim());
  const isPrivacyProtectionEnabled = !isPublicRepost && pet.enablePrivacy === true;
  const featureText = (() => {
    const t = String(pet.features || "").replace(/\uFFFC/g, "").trim();
    if (!t) return "暫無描述";
    if (/^(na|n\/a|null|nil|無|未知)$/i.test(t)) return "暫無描述";
    return isPrivacyProtectionEnabled ? maskPhoneNumbersInText(t) : t;
  })();

  return (
    <div className="fixed inset-0 z-[1550] bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="flex min-h-full items-end justify-center p-0 pt-10 sm:items-center sm:p-6">
        <div
          className="relative z-50 mx-auto w-full max-h-[88svh] md:max-h-[90vh] overflow-hidden rounded-t-3xl bg-white shadow-2xl transition-transform duration-300 md:max-w-5xl md:rounded-3xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="sticky top-0 z-20 border-b border-gray-100 bg-white py-3 md:pb-3.5 md:pt-5">
            <div className="flex items-center justify-between gap-4 px-4 md:items-start md:px-6">
              <div className="min-w-0 truncate text-base font-black leading-snug text-slate-800 md:hidden">
                🚨 {pet.title || "尋寵個案詳情"}
              </div>
              <div className="hidden pr-10 text-2xl font-black leading-snug text-gray-900 md:block md:text-[2.1rem]">
                {pet.title}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="關閉彈窗"
                className="shrink-0 rounded-full bg-slate-100 p-2 text-gray-600 transition-colors hover:bg-slate-200 hover:text-gray-900"
              >
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>
          </div>

          <div className="max-h-[calc(88svh-4rem)] overflow-y-auto pt-0 md:max-h-[calc(90vh-5.5rem)] md:pt-5">
            {/* Mobile-only ① Full-width Hero Photo (uncropped object-contain with soft blurred backdrop) + ② Pet Name & Breed */}
            <div className="md:hidden">
              {pet.photoUrl ? (
                <div className="relative flex h-[300px] max-h-[45vh] w-full items-center justify-center overflow-hidden bg-slate-900/5">
                  <img
                    src={pet.photoUrl}
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-55 blur-xl"
                  />
                  <img
                    src={pet.photoUrl}
                    alt={pet.title}
                    className="relative z-10 h-full w-full object-contain"
                  />
                  <div
                    style={{
                      position: "absolute",
                      right: "10px",
                      bottom: "10px",
                      zIndex: 20,
                      backgroundColor: "rgba(255, 255, 255, 0.52)",
                      backdropFilter: "blur(4px)",
                      WebkitBackdropFilter: "blur(4px)",
                      color: "rgba(15, 23, 42, 0.72)",
                      padding: "4px 10px",
                      borderRadius: "9999px",
                      boxShadow: "0 2px 10px rgba(0,0,0,0.12)",
                      fontWeight: 800,
                      fontSize: "11px",
                      letterSpacing: "0.08em",
                      whiteSpace: "nowrap",
                      border: "1px solid rgba(255, 255, 255, 0.5)",
                      pointerEvents: "none",
                      userSelect: "none",
                      display: "flex",
                      alignItems: "center",
                    }}
                  >
                    <span style={{ letterSpacing: "normal", marginRight: "4px", fontSize: "12px" }}>🐾</span>
                    日日寵 尋寵地圖
                  </div>
                </div>
              ) : (
                <div className="flex aspect-[16/9] w-full items-center justify-center bg-slate-100 text-sm font-semibold text-slate-500">
                  暫無相片
                </div>
              )}

              <div className="px-4 pt-3.5 pb-1">
                <h2 className="text-2xl font-black leading-tight text-slate-900">{pet.title}</h2>
                {pet.breed ? (
                  <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-orange-50 px-3 py-1 text-xs font-black text-orange-800 ring-1 ring-orange-200">
                    <span>🏷️</span>
                    <span>{pet.breed}</span>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="px-4 pb-6 pt-3 md:px-6 md:pt-0">
              <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-2">
                <div className="flex flex-col gap-3.5">
                  {/* ③ Location & Time */}
                  <div className="order-1 space-y-2.5 rounded-2xl bg-slate-50 p-4">
                    <div className="text-base font-medium text-slate-800">
                      <span className="font-black">📍 詳細地點：</span>
                      {pet.locationName}
                    </div>
                    <div className="text-base font-medium text-slate-800">
                      <span className="font-black">⏰ 發生時間：</span>
                      {formatHongKongDateTime(pet.lostTime)}
                    </div>
                    <div className="text-base font-medium text-slate-800">
                      <span className="font-black">👤 聯絡人身份：</span>
                      {pet.contactIdentity}
                    </div>
                    {pet.breed ? (
                      <div className="hidden text-base font-medium text-slate-800 md:block">
                        <span className="font-black">🏷️ 品種：</span>
                        {pet.breed}
                      </div>
                    ) : null}
                  </div>

                  {/* ④ Contact Method + PM / WhatsApp / Call buttons (4th on mobile, 3rd on desktop) */}
                  <div className="order-2 space-y-3 md:order-3">
                    <div className="rounded-2xl bg-red-50 p-4 ring-1 ring-red-100">
                      <div className="text-sm font-bold text-slate-600">
                        {isPublicRepost
                          ? "📞 原帖公開聯絡方法"
                          : isPrivacyProtectionEnabled
                            ? "📞 主人已隱藏聯絡電話"
                            : "📞 聯絡方式"}
                      </div>
                      <div className="mt-1.5 text-base font-bold leading-relaxed text-red-700">
                        {!whatsappHref && !telHref
                          ? canOpenSourceHref
                            ? "原帖未留電話，請按下方「🧾 主 post / 原貼文連結」或提交目擊回報聯絡。"
                            : "報料人未留電話，請於下方「實時目擊時間軸」提交最新線索。"
                          : isPrivacyProtectionEnabled
                            ? `主人已隱藏聯絡電話，請按下方綠色「WhatsApp ${contactTarget}」按鈕聯絡或提交目擊回報。`
                            : pet.phone}
                      </div>
                    </div>

                    {pet.userId ? (
                      <StartPmButton
                        sourceType="sos"
                        sourceId={pet.id}
                        sourceTitle={`尋寵：${pet.title}`}
                        sourceUrl={`/sos/${pet.id}`}
                        ownerUserId={pet.userId}
                        ownerLabel={contactTarget || "主人"}
                        buttonLabel={`💬 PM 聯絡${contactTarget || "主人"}（站內私訊）`}
                        className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-2xl bg-sky-600 px-4 py-3 text-center text-sm font-black text-white shadow-sm hover:bg-sky-700"
                      />
                    ) : null}

                    <SosOwnerClaimSection
                      petId={pet.id}
                      petTitle={petTitle}
                      caseType={pet.caseType}
                      hasOwnerUserId={Boolean(pet.userId)}
                      showToast={showToast}
                    />

                    <div className="grid grid-cols-2 gap-2">
                      <a
                        href={whatsappHref || "#"}
                        target={whatsappHref ? "_blank" : undefined}
                        rel={whatsappHref ? "noopener noreferrer" : undefined}
                        className={[
                          "flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl px-3 py-3 text-center text-sm font-black shadow-sm",
                          whatsappHref
                            ? "bg-[#25D366] text-white hover:bg-[#20ba5a]"
                            : "cursor-not-allowed border border-slate-300 bg-slate-100 text-slate-600",
                        ].join(" ")}
                        aria-disabled={!whatsappHref}
                        onClick={(e) => {
                          e.preventDefault();
                          if (!whatsappHref) {
                            showToast("此案件刊登者未提供聯絡電話，請留意原帖或使用目擊回報。", "error");
                            return;
                          }
                          if (isPrivacyProtectionEnabled) {
                            onOpenScamWarning(whatsappHref, "whatsapp");
                            return;
                          }
                          window.open(whatsappHref, "_blank");
                        }}
                      >
                        {whatsappHref ? (
                          <>
                            <svg viewBox="0 0 32 32" width="18" height="18" fill="currentColor" aria-hidden="true">
                              <path d="M16 3C9.383 3 4 8.383 4 15c0 2.27.634 4.468 1.84 6.385L4.5 29l7.805-1.297A11.93 11.93 0 0 0 16 27c6.617 0 12-5.383 12-12S22.617 3 16 3zm0 21.6c-1.97 0-3.9-.527-5.58-1.523l-.4-.236-4.63.77.78-4.515-.257-.416A9.552 9.552 0 0 1 6.4 15C6.4 9.706 10.706 5.4 16 5.4S25.6 9.706 25.6 15 21.294 24.6 16 24.6zm5.513-7.208c-.302-.152-1.785-.88-2.062-.98-.277-.1-.479-.152-.68.152-.202.303-.781.98-.959 1.183-.176.202-.353.227-.655.076-.302-.152-1.274-.469-2.426-1.495-.896-.798-1.5-1.784-1.676-2.087-.176-.303-.019-.466.133-.618.136-.135.303-.353.454-.53.152-.176.202-.303.303-.505.101-.202.05-.379-.025-.53-.076-.152-.68-1.637-.932-2.24-.245-.589-.494-.509-.68-.519l-.58-.01c-.202 0-.53.076-.807.379-.277.303-1.06 1.036-1.06 2.526 0 1.49 1.086 2.93 1.237 3.132.152.202 2.14 3.269 5.183 4.585.724.312 1.288.499 1.728.639.726.231 1.386.198 1.907.12.582-.087 1.785-.73 2.037-1.434.252-.705.252-1.309.176-1.434-.075-.126-.277-.202-.579-.354z" />
                            </svg>
                            {`WhatsApp ${contactTarget}`}
                          </>
                        ) : (
                          "WhatsApp（未提供電話）"
                        )}
                      </a>
                      <a
                        href={telHref || "#"}
                        className={[
                          "flex min-h-[44px] items-center justify-center rounded-2xl border px-3 py-3 text-center text-sm font-black shadow-sm",
                          telHref
                            ? "border-red-200 bg-white text-red-700 hover:bg-red-50"
                            : "cursor-not-allowed border-slate-300 bg-slate-100 text-slate-600",
                        ].join(" ")}
                        aria-disabled={!telHref}
                        onClick={(e) => {
                          e.preventDefault();
                          if (!telHref) {
                            showToast("此案件刊登者未提供聯絡電話。", "error");
                            return;
                          }
                          if (isPrivacyProtectionEnabled) {
                            onOpenScamWarning(telHref, "tel");
                            return;
                          }
                          window.location.href = telHref;
                        }}
                      >
                        {telHref ? `📞 致電${contactTarget}` : "📞 刊登者未提供電話"}
                      </a>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const url = String(pet.sourceUrl || "").trim();
                        if (/^https?:\/\//i.test(url)) {
                          window.open(url, "_blank", "noopener,noreferrer");
                          return;
                        }
                        showToast("此案件暫無附帶第三方原貼文連結", "error");
                      }}
                      disabled={!canOpenSourceHref}
                      className={[
                        "flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 shadow-sm transition-colors",
                        canOpenSourceHref
                          ? "cursor-pointer border border-gray-200 bg-white font-medium text-gray-700 hover:bg-gray-50"
                          : "cursor-not-allowed border border-slate-200 bg-slate-50 font-medium text-slate-400",
                      ].join(" ")}
                    >
                      🧾 主 post / 原貼文連結
                    </button>
                  </div>

                  {/* ⑤ Features & Other details (5th on mobile, 2nd on desktop) */}
                  <div className="order-3 rounded-2xl bg-gray-50 p-4 text-base font-medium leading-relaxed text-gray-700 md:order-2 md:text-lg">
                    <div className="mb-2 text-sm font-bold text-slate-600">🐾 毛孩特徵</div>
                    <div className="whitespace-pre-line">{featureText}</div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="hidden md:block">
                    {pet.photoUrl ? (
                      <div
                        className="relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl bg-slate-900/5 shadow-sm ring-1 ring-black/5"
                        style={{ position: "relative" }}
                      >
                        <img
                          src={pet.photoUrl}
                          alt=""
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-55 blur-xl"
                        />
                        <img
                          src={pet.photoUrl}
                          alt={pet.title}
                          className="relative z-10 h-full w-full object-contain"
                          loading="lazy"
                        />
                        <div
                          style={{
                            position: "absolute",
                            right: "10px",
                            bottom: "10px",
                            zIndex: 20,
                            backgroundColor: "rgba(255, 255, 255, 0.52)",
                            backdropFilter: "blur(4px)",
                            WebkitBackdropFilter: "blur(4px)",
                            color: "rgba(15, 23, 42, 0.72)",
                            padding: "5px 12px",
                            borderRadius: "9999px",
                            boxShadow: "0 2px 10px rgba(0,0,0,0.12)",
                            fontWeight: 800,
                            fontSize: "12px",
                            letterSpacing: "0.1em",
                            whiteSpace: "nowrap",
                            border: "1px solid rgba(255, 255, 255, 0.5)",
                            pointerEvents: "none",
                            userSelect: "none",
                            display: "flex",
                            alignItems: "center",
                          }}
                        >
                          <span
                            style={{
                              letterSpacing: "normal",
                              marginRight: "5px",
                              fontSize: "13px",
                            }}
                          >
                            🐾
                          </span>
                          日日寵 尋寵地圖
                        </div>
                      </div>
                    ) : (
                      <div className="flex aspect-square w-full items-center justify-center rounded-2xl bg-slate-100 text-sm font-semibold text-slate-500 shadow-sm ring-1 ring-black/5">
                        暫無相片
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl border border-orange-200 bg-orange-50/60 p-3.5 shadow-sm">
                    <div className="mb-2.5 text-xs font-black text-orange-900">
                      🚀 免費擴散尋寵工具
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={onQuickDownloadPoster}
                        disabled={isQuickDownloading}
                        className={[
                          "rounded-xl bg-orange-500 px-3 py-3 text-center text-xs font-black text-white shadow-sm transition",
                          isQuickDownloading ? "opacity-60" : "hover:bg-orange-600",
                        ].join(" ")}
                      >
                        {isQuickDownloading ? "⏳ 生成 PDF 中…" : "📄 下載 A4 街招 PDF"}
                      </button>

                      <button
                        type="button"
                        disabled={isDownloadingStory}
                        onClick={async () => {
                          if (isDownloadingStory) return;
                          setIsDownloadingStory(true);
                          try {
                            const origin =
                              typeof window !== "undefined" ? window.location.origin : "https://daydaypet.hk";
                            await downloadStoryPng({
                              petName: pet.title,
                              location: pet.locationName,
                              lostTime: pet.lostTime,
                              features: featureText,
                              phone: isPrivacyProtectionEnabled ? "" : pet.phone || "",
                              petImage: pet.photoUrl || "",
                              mapSnapshotUrl: "",
                              qrUrl: `${origin}/sos/${encodeURIComponent(pet.id)}`,
                              caseType: pet.caseType,
                            });
                            setStoryFeedback({
                              tone: "success",
                              text: "✅ 已開始下載 IG Story 轉發圖（1080×1920 PNG），請查看瀏覽器下載清單。",
                            });
                            showToast("📱 已下載 IG Story / WhatsApp 轉發圖（1080×1920）", "success");
                          } catch (err) {
                            const reason =
                              err instanceof Error && err.message
                                ? err.message
                                : "瀏覽器限制或圖片載入異常，請稍後再試或改用 A4 PDF 下載。";
                            setStoryFeedback({
                              tone: "error",
                              text: `❌ 生成 IG Story 圖失敗：${reason}`,
                            });
                            showToast(`生成轉發圖失敗：${reason}`, "error");
                          } finally {
                            setIsDownloadingStory(false);
                          }
                        }}
                        className="rounded-xl border border-orange-300 bg-white px-3 py-3 text-center text-xs font-black text-orange-800 shadow-sm transition hover:bg-orange-100 disabled:opacity-60"
                      >
                        {isDownloadingStory ? "⏳ 生成圖中…" : "📱 下載 IG Story 圖"}
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          const origin =
                            typeof window !== "undefined" ? window.location.origin : "https://daydaypet.hk";
                          const copy = buildSosSocialPostCopy({
                            id: pet.id,
                            title: pet.title,
                            caseType: pet.caseType,
                            district: pet.district,
                            locationName: pet.locationName,
                            lostTime: pet.lostTime,
                            breed: pet.breed,
                            features: featureText,
                            phone: pet.phone,
                            hidePhone: isPrivacyProtectionEnabled,
                            origin,
                          });
                          try {
                            await navigator.clipboard.writeText(copy);
                            showToast("📣 已複製 FB / IG / Threads / WhatsApp 轉發文案！", "success");
                          } catch {
                            showToast("複製失敗，請手動複製連結", "error");
                          }
                        }}
                        className="flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-center text-xs font-black text-slate-800 shadow-sm transition hover:bg-slate-50"
                      >
                        📣 複製社交文案
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const shareOrigin =
                            typeof window !== "undefined" &&
                            window.location.hostname !== "localhost" &&
                            window.location.hostname !== "127.0.0.1"
                              ? window.location.origin
                              : "https://www.daydaypethk.com";
                          const copy = buildSosSocialPostCopy({
                            id: pet.id,
                            title: pet.title,
                            caseType: pet.caseType,
                            district: pet.district,
                            locationName: pet.locationName,
                            lostTime: pet.lostTime,
                            breed: pet.breed,
                            features: featureText,
                            phone: pet.phone,
                            hidePhone: isPrivacyProtectionEnabled,
                            origin: shareOrigin,
                          });
                          window.open(`https://wa.me/?text=${encodeURIComponent(copy)}`, "_blank", "noopener,noreferrer");
                        }}
                        className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-emerald-200 bg-emerald-600 px-3 py-2.5 text-center text-xs font-black text-white shadow-sm transition hover:bg-emerald-700"
                      >
                        💬 轉發 WhatsApp
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const shareOrigin =
                            typeof window !== "undefined" &&
                            window.location.hostname !== "localhost" &&
                            window.location.hostname !== "127.0.0.1"
                              ? window.location.origin
                              : "https://www.daydaypethk.com";
                          const caseShareUrl = `${shareOrigin}/sos/${encodeURIComponent(pet.id)}`;
                          const copy = buildSosSocialPostCopy({
                            id: pet.id,
                            title: pet.title,
                            caseType: pet.caseType,
                            district: pet.district,
                            locationName: pet.locationName,
                            lostTime: pet.lostTime,
                            breed: pet.breed,
                            features: featureText,
                            phone: pet.phone,
                            hidePhone: isPrivacyProtectionEnabled,
                            origin: shareOrigin,
                          });
                          navigator.clipboard?.writeText(copy).catch(() => {});
                          const fbUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(caseShareUrl)}&quote=${encodeURIComponent(copy)}`;
                          window.open(fbUrl, "_blank", "noopener,noreferrer");
                          showToast("📘 已開啟 Facebook 分享畫面（文案亦已複製備用）", "success");
                        }}
                        className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-[#1877F2] px-3 py-2.5 text-center text-xs font-black text-white shadow-sm transition hover:bg-[#166FE5]"
                      >
                        📘 轉發到 Facebook
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const shareOrigin =
                            typeof window !== "undefined" &&
                            window.location.hostname !== "localhost" &&
                            window.location.hostname !== "127.0.0.1"
                              ? window.location.origin
                              : "https://www.daydaypethk.com";
                          const copy = buildSosSocialPostCopy({
                            id: pet.id,
                            title: pet.title,
                            caseType: pet.caseType,
                            district: pet.district,
                            locationName: pet.locationName,
                            lostTime: pet.lostTime,
                            breed: pet.breed,
                            features: featureText,
                            phone: pet.phone,
                            hidePhone: isPrivacyProtectionEnabled,
                            origin: shareOrigin,
                          });
                          const threadsUrl = `https://www.threads.net/intent/post?text=${encodeURIComponent(copy)}`;
                          window.open(threadsUrl, "_blank", "noopener,noreferrer");
                          showToast("🧵 已開啟 Threads 發帖畫面（已預填文案及連結）", "success");
                        }}
                        className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-slate-950 px-3 py-2.5 text-center text-xs font-black text-white shadow-sm transition hover:bg-slate-800"
                      >
                        🧵 轉發到 Threads
                      </button>
                    </div>
                    {storyFeedback ? (
                      <div
                        className={[
                          "mt-2.5 rounded-xl px-3 py-2 text-xs font-bold ring-1",
                          storyFeedback.tone === "success"
                            ? "bg-emerald-50 text-emerald-900 ring-emerald-200"
                            : "bg-red-50 text-red-700 ring-red-200",
                        ].join(" ")}
                      >
                        {storyFeedback.text}
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="md:col-span-2">
                  <div className="mt-1 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
                    <div className="flex items-center justify-between gap-3">
                      <div className="text-sm font-black text-slate-900">實時目擊時間軸</div>
                      <button
                        type="button"
                        onClick={onOpenTimelineReport}
                        className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-black text-white"
                      >
                        ➕ 報告最新目擊
                      </button>
                    </div>

                    {timelineReportOpen ? (
                      <div className="mt-4 rounded-2xl bg-white p-4 ring-1 ring-slate-200">
                        <label className="block">
                          <div className="text-xs font-black text-slate-700">目擊時間</div>
                          <input
                            value={timelineReportTime}
                            onChange={(e) => onChangeTimelineReportTime(e.target.value)}
                            className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                            placeholder="2026年06月15日 16:30"
                          />
                        </label>

                        <label className="mt-3 block">
                          <div className="text-xs font-black text-slate-700">情報內容描述</div>
                          <textarea
                            value={timelineReportText}
                            onChange={(e) => onChangeTimelineReportText(e.target.value)}
                            className="mt-2 min-h-[84px] w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                            placeholder="例：在太安樓地下街看見一隻橙色貓貓往港鐵站方向跑去"
                          />
                        </label>

                        <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-3">
                          <div className="text-xs font-black text-slate-900">
                            📞 你的聯絡方法（手機號碼或電郵，至少填一項）
                          </div>
                          <div className="mt-1 text-xs font-bold text-amber-900">
                            🔒 聯絡方法只會俾主人同平台管理員睇到，唔會公開
                          </div>
                          <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            <label className="block">
                              <div className="text-[11px] font-black text-slate-700">手機號碼（香港 8 位數字）</div>
                              <input
                                type="tel"
                                inputMode="tel"
                                value={timelineReportPhone}
                                onChange={(e) => onChangeTimelineReportPhone(e.target.value)}
                                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                                placeholder="例如 9123 4567"
                              />
                            </label>
                            <label className="block">
                              <div className="text-[11px] font-black text-slate-700">電郵地址</div>
                              <input
                                type="email"
                                inputMode="email"
                                value={timelineReportEmail}
                                onChange={(e) => onChangeTimelineReportEmail(e.target.value)}
                                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                                placeholder="例如 name@example.com"
                              />
                            </label>
                          </div>
                        </div>

                        <div className="mt-3">
                          <div className="text-xs font-black text-slate-700">📸 上傳現場相片 (選填)</div>
                          <label
                            htmlFor="timeline-sighting-image"
                            className="mt-2 flex cursor-pointer items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-center"
                          >
                            <div>
                              <div className="text-sm font-black text-slate-900">
                                {timelineReportImageUrl ? "重新選擇現場相片" : "點擊上傳現場相片"}
                              </div>
                              <div className="mt-1 text-xs font-semibold text-slate-500">
                                支援 JPG / PNG / WEBP，大小上限 5MB
                              </div>
                            </div>
                          </label>
                          <input
                            id="timeline-sighting-image"
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            onChange={(e) => onHandleTimelineImageFile(e.target.files?.[0])}
                          />

                          {timelineReportImageUrl ? (
                            <div className="mt-3 rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
                              <div className="relative overflow-hidden rounded-xl">
                                <img
                                  src={timelineReportImageUrl}
                                  alt="最新目擊現場相片預覽"
                                  className="h-32 w-full object-cover"
                                />
                                <PhotoWatermarkOverlay />
                              </div>
                              <div className="mt-3 flex flex-wrap gap-2">
                                <label
                                  htmlFor="timeline-sighting-image"
                                  className="cursor-pointer rounded-xl bg-white px-3 py-2 text-xs font-black text-slate-900 ring-1 ring-slate-200"
                                >
                                  重選圖片
                                </label>
                                <button
                                  type="button"
                                  onClick={onClearTimelineReportImage}
                                  className="rounded-xl bg-white px-3 py-2 text-xs font-black text-red-600 ring-1 ring-slate-200"
                                >
                                  刪除圖片
                                </button>
                              </div>
                            </div>
                          ) : null}
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={onSubmitTimelineReport}
                            disabled={isSubmittingTimelineReport}
                            className={[
                              "rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-black text-white",
                              isSubmittingTimelineReport ? "opacity-60" : "",
                            ].join(" ")}
                          >
                            {isSubmittingTimelineReport ? "⏳ 提交中…" : "📤 提交情報"}
                          </button>
                          <button
                            type="button"
                            onClick={onCloseTimelineReport}
                            className="rounded-2xl bg-slate-100 px-4 py-3 text-sm font-black text-slate-900"
                          >
                            取消
                          </button>
                        </div>
                      </div>
                    ) : null}

                    <div className="mt-3 space-y-3">
                      {(() => {
                        const publicTimeline = pet.timeline.filter(
                          (entry) => !/^(?:🐱|🌐)\s*來源：/.test(String(entry?.text || "").trim()),
                        );
                        if (publicTimeline.length === 0) {
                          return <div className="text-sm font-semibold text-slate-600">暫無目擊紀錄更新</div>;
                        }
                        return publicTimeline.map((t, idx) => (
                          <div key={`${t.time}-${idx}`} className="relative pl-6">
                            <div className="absolute left-2 top-0 h-full border-l-2 border-slate-200" />
                            <div className="absolute left-[7px] top-1 h-3 w-3 rounded-full bg-slate-900" />
                            <div className="text-sm font-bold text-slate-900">
                              {formatTimelineTimeForDisplay(t.time)}{" "}
                              <span className="font-medium text-slate-700">
                                {isPrivacyProtectionEnabled ? maskPhoneNumbersInText(t.text) : t.text}
                              </span>
                            </div>
                            {t.reporterPhone || t.reporterEmail ? (
                              <div className="mt-1.5 inline-flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900">
                                <span>🔒 報料人聯絡（僅主人及管理員可見）：</span>
                                {t.reporterPhone ? (
                                  <a
                                    href={`tel:${t.reporterPhone.replace(/\s+/g, "")}`}
                                    className="underline decoration-emerald-500 underline-offset-2 hover:text-emerald-700"
                                  >
                                    📞 {t.reporterPhone}
                                  </a>
                                ) : null}
                                {t.reporterEmail ? (
                                  <a
                                    href={`mailto:${t.reporterEmail}`}
                                    className="underline decoration-emerald-500 underline-offset-2 hover:text-emerald-700"
                                  >
                                    ✉️ {t.reporterEmail}
                                  </a>
                                ) : null}
                              </div>
                            ) : null}
                            {t.imageUrl ? (
                              <button
                                type="button"
                                onClick={() => onOpenTimelineLightbox(t.imageUrl)}
                                className="relative z-10 mt-2 inline-flex w-fit cursor-pointer overflow-hidden rounded-xl ring-1 ring-slate-200 transition hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-slate-400 pointer-events-auto"
                                aria-label="放大查看目擊現場相片"
                              >
                                <img
                                  src={t.imageUrl}
                                  alt="最新目擊現場相片"
                                  className="pointer-events-none block h-28 w-auto max-w-xs object-cover"
                                  loading="lazy"
                                />
                                <PhotoWatermarkOverlay />
                              </button>
                            ) : null}
                          </div>
                        ));
                      })()}
                    </div>
                  </div>
                </div>
              </div>

              <SosCaseRetentionFooter
                currentPetId={pet.id}
                currentDistrict={pet.district}
                currentPetType={pet.species}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
