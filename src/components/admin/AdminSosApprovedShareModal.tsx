"use client";

import { useState } from "react";
import type { PetRow } from "@/lib/pets/db";
import { getDisplayAddress } from "@/lib/pets/display";
import { maskPhoneNumbersInText, shouldHidePetPhone } from "@/lib/pets/phone-mask";

function formatPetTitle(
  petName?: string | null,
  breed?: string | null,
  style: "parens" | "dot" = "parens",
): string {
  const name = String(petName || "").trim();
  const cleanBreed = String(breed || "").trim();
  if (!name && !cleanBreed) return "（未命名）";
  if (!name) return cleanBreed;
  if (!cleanBreed) return name;
  const lowerName = name.toLowerCase();
  const lowerBreed = cleanBreed.toLowerCase();
  if (lowerName === lowerBreed || lowerName.includes(lowerBreed)) {
    return name;
  }
  return style === "parens" ? `${name}（${cleanBreed}）` : `${name} · ${cleanBreed}`;
}

function formatHkLostTime(raw?: string | null): string {
  const text = String(raw || "").trim();
  if (!text) return "詳見個案頁面";
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) {
    return text.replace("T", " ").slice(0, 16);
  }
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(parsed);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const yyyy = get("year");
  const mm = get("month");
  const dd = get("day");
  const hh = get("hour") === "24" ? "00" : get("hour");
  const min = get("minute");
  if (yyyy && mm && dd && hh && min) {
    return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
  }
  return text.replace("T", " ").slice(0, 16);
}

function buildShareCopy(pet: PetRow): string {
  const caseHeader =
    pet.case_type === "found_rescued"
      ? "🏡【已救起搵主人】請大家幫手轉發搵返主人！"
      : pet.case_type === "spotted_unrescued"
        ? "👁️【目擊毛孩】附近街坊請幫手留意！"
        : "🚨【緊急尋寵】請大家幫手留意及分享！";

  const addr = getDisplayAddress(pet.location, pet.manual_address) || pet.district || "香港";
  const hidePhone = shouldHidePetPhone(pet);
  const cleanFeatures = hidePhone
    ? maskPhoneNumbersInText(pet.features || "")
    : String(pet.features || "").trim();
  const contactLine = hidePhone
    ? "📞 聯絡方式：主人已隱藏電話，請按下方連結透過網站聯絡主人或提交目擊"
    : pet.phone
      ? `📞 聯絡方式：${pet.phone}`
      : "📞 聯絡方式：請按下方連結查看原帖或提交目擊";

  const timeText = formatHkLostTime(pet.lost_time);
  const petDisplayTitle = formatPetTitle(pet.pet_name, pet.breed, "parens");

  const lines = [
    caseHeader,
    "",
    `🐾 毛孩：${petDisplayTitle}`,
    `📍 地點：${pet.district && !addr.includes(pet.district) ? `${pet.district} ` : ""}${addr}`,
    `⏰ 時間：${timeText}`,
    ...(cleanFeatures ? [`✨ 特徵：${cleanFeatures}`] : []),
    contactLine,
    "",
    `🗺️ 尋寵地圖個案詳情及目擊回報：`,
    `https://www.daydaypethk.com/sos/${pet.id}`,
    "",
    "🙏 懇請附近街坊幫忙留意及轉發，幫毛孩早日平安回家！",
  ];
  return lines.join("\n");
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
): number {
  const paragraphs = String(text || "").split(/\r?\n/);
  let currentY = y;
  let lineCount = 0;

  for (const para of paragraphs) {
    let line = "";
    for (const ch of Array.from(para)) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line) {
        lineCount += 1;
        if (lineCount > maxLines) return currentY;
        ctx.fillText(line, x, currentY);
        currentY += lineHeight;
        line = ch;
      } else {
        line = test;
      }
    }
    if (line) {
      lineCount += 1;
      if (lineCount > maxLines) return currentY;
      ctx.fillText(line, x, currentY);
      currentY += lineHeight;
    }
  }
  return currentY;
}

export default function AdminSosApprovedShareModal({
  pet,
  onClose,
}: {
  pet: PetRow | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [posterError, setPosterError] = useState("");
  const [photoWarning, setPhotoWarning] = useState("");
  const [allowPlaceholderOnce, setAllowPlaceholderOnce] = useState(false);

  if (!pet) return null;

  const shareText = buildShareCopy(pet);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = shareText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  };

  const loadPosterPhoto = async (rawUrl: string): Promise<HTMLImageElement | null> => {
    const clean = String(rawUrl || "").trim();
    if (!clean) return null;

    const loadFromBlobUrl = (blob: Blob) =>
      new Promise<HTMLImageElement>((resolve, reject) => {
        const objUrl = URL.createObjectURL(blob);
        const el = new Image();
        el.onload = () => {
          URL.revokeObjectURL(objUrl);
          resolve(el);
        };
        el.onerror = () => {
          URL.revokeObjectURL(objUrl);
          reject(new Error("圖片解碼失敗"));
        };
        el.src = objUrl;
      });

    const candidates: string[] = [];
    if (clean.startsWith("/api/image-proxy") || clean.startsWith("data:image/")) {
      candidates.push(clean);
    } else if (/^https?:\/\//i.test(clean)) {
      candidates.push(`/api/image-proxy?url=${encodeURIComponent(clean)}`);
      candidates.push(clean);
    } else {
      candidates.push(clean);
    }

    for (const src of candidates) {
      try {
        const res = await fetch(src, { cache: "no-store" });
        if (!res.ok) continue;
        const blob = await res.blob();
        if (!blob.type.startsWith("image/") && blob.size === 0) continue;
        return await loadFromBlobUrl(blob);
      } catch {
        continue;
      }
    }
    return null;
  };

  const handleDownloadPoster = async (forceWithoutPhoto = false) => {
    if (downloading) return;
    setDownloading(true);
    setPosterError("");
    setPhotoWarning("");
    try {
      const loadedImg = pet.image_url ? await loadPosterPhoto(pet.image_url) : null;
      if (!loadedImg && !forceWithoutPhoto && !allowPlaceholderOnce) {
        setPhotoWarning(
          pet.image_url
            ? "⚠️ 呢宗未載到相（原圖連結可能已失效或暫時無法讀取）。建議先更換相片；如仍要下載無相佔位版海報，請再按一次下方按鈕。"
            : "⚠️ 呢宗個案未有相片，海報將會顯示佔位字樣。如確認要下載無相版海報，請再按一次下方按鈕。",
        );
        setAllowPlaceholderOnce(true);
        return;
      }
      setAllowPlaceholderOnce(false);

      const W = 1080;
      const H = 1350;
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("瀏覽器不支援海報產生器");

      // Background
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, W, H);

      // Header Banner
      const headerColor =
        pet.case_type === "found_rescued"
          ? "#16a34a"
          : pet.case_type === "spotted_unrescued"
            ? "#2563eb"
            : "#dc2626";
      ctx.fillStyle = headerColor;
      ctx.fillRect(0, 0, W, 170);

      ctx.fillStyle = "#ffffff";
      ctx.font = "900 54px 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
      const bannerTitle =
        pet.case_type === "found_rescued"
          ? "🏡 已救起搵主人"
          : pet.case_type === "spotted_unrescued"
            ? "👁️ 緊急目擊毛孩"
            : "🚨 緊急尋寵・請幫手留意";
      ctx.fillText(bannerTitle, 56, 102);

      ctx.font = "700 26px 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.fillText("日日寵 DayDayPet 香港尋寵地圖  |  www.daydaypethk.com", 56, 146);

      // Pet Photo box
      const imgX = 56;
      const imgY = 200;
      const imgW = W - 112;
      const imgH = 540;
      ctx.fillStyle = "#f1f5f9";
      ctx.fillRect(imgX, imgY, imgW, imgH);

      if (loadedImg) {
        const scale = Math.min(imgW / loadedImg.width, imgH / loadedImg.height);
        const drawW = loadedImg.width * scale;
        const drawH = loadedImg.height * scale;
        ctx.drawImage(
          loadedImg,
          imgX + (imgW - drawW) / 2,
          imgY + (imgH - drawH) / 2,
          drawW,
          drawH,
        );
      } else {
        ctx.fillStyle = "#94a3b8";
        ctx.font = "700 32px 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
        ctx.fillText("（毛孩相片請見個案連結）", imgX + 300, imgY + 280);
      }

      // Details block
      let y = 795;
      ctx.fillStyle = "#0f172a";
      ctx.font = "900 44px 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
      ctx.fillText(
        formatPetTitle(pet.pet_name, pet.breed, "dot"),
        56,
        y,
      );
      y += 56;

      const addr = getDisplayAddress(pet.location, pet.manual_address) || pet.district || "香港";
      const timeText = formatHkLostTime(pet.lost_time);
      const hidePhone = shouldHidePetPhone(pet);
      const cleanFeatures = hidePhone
        ? maskPhoneNumbersInText(pet.features || "")
        : String(pet.features || "").trim();

      ctx.font = "700 30px 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
      ctx.fillStyle = "#334155";
      y = wrapCanvasText(ctx, `📍 地點：${addr}`, 56, y, W - 112, 42, 2);
      y += 8;
      ctx.fillText(`⏰ 時間：${timeText}`, 56, y);
      y += 46;
      if (cleanFeatures) {
        y = wrapCanvasText(ctx, `✨ 特徵：${cleanFeatures}`, 56, y, W - 112, 40, 4);
        y += 10;
      }

      const contactStr = hidePhone
        ? "📞 主人已隱藏電話，請到日日寵網站按掣聯絡或報目擊"
        : pet.phone
          ? `📞 聯絡：${pet.phone}`
          : "📞 請到日日寵網站查看原帖或提交目擊";
      ctx.fillStyle = headerColor;
      ctx.font = "900 30px 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
      wrapCanvasText(ctx, contactStr, 56, y, W - 112, 40, 2);

      // Footer
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, H - 110, W, 110);
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 28px 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
      ctx.fillText(`🔗 個案直入：https://www.daydaypethk.com/sos/${pet.id}`, 56, H - 46);

      const filename = `daydaypet-sos-${(pet.pet_name || pet.id).replace(/[^\w\u4e00-\u9fff-]/g, "_")}.png`;
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      const a = document.createElement("a");
      a.download = filename;
      if (blob) {
        const url = URL.createObjectURL(blob);
        a.href = url;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(url), 10000);
      } else {
        a.href = canvas.toDataURL("image/png");
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    } catch (e) {
      setPosterError(e instanceof Error ? e.message : "下載海報失敗");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-xs font-black text-emerald-700">✅ 案件已批准上線</div>
            <h3 className="mt-1 text-xl font-black text-slate-900">
              一鍵複製分享文案 ＋ 下載海報圖
            </h3>
            <p className="mt-1 text-xs font-semibold text-slate-500">
              複製後可直接手動貼上至 Facebook 專頁／IG／Threads（唔會自動發帖）。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-black text-slate-600 hover:bg-slate-200"
          >
            ✕
          </button>
        </div>

        <textarea
          readOnly
          rows={11}
          value={shareText}
          className="mt-4 w-full rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-sm font-semibold leading-relaxed text-slate-800"
        />

        {photoWarning ? (
          <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-bold text-amber-900">
            {photoWarning}
          </div>
        ) : null}

        {posterError ? (
          <div className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
            {posterError}
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="min-h-[44px] flex-1 rounded-2xl bg-emerald-600 px-4 py-2.5 text-sm font-black text-white shadow-sm hover:bg-emerald-700"
          >
            {copied ? "✅ 已複製文案！" : "📋 一鍵複製分享文案"}
          </button>
          <button
            type="button"
            disabled={downloading}
            onClick={() => void handleDownloadPoster()}
            className="min-h-[44px] flex-1 rounded-2xl bg-slate-900 px-4 py-2.5 text-sm font-black text-white shadow-sm hover:bg-slate-800 disabled:opacity-60"
          >
            {downloading
              ? "產生海報中…"
              : allowPlaceholderOnce
                ? "⚠️ 仍要下載無相版海報 (PNG)"
                : "🖼️ 一鍵下載海報圖 (PNG)"}
          </button>
        </div>
      </div>
    </div>
  );
}
