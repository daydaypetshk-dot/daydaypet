"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";

export type PassportCardData = {
  id: string;
  pet_name: string;
  pet_type: "cat" | "dog" | "bird" | "other";
  breed: string | null;
  gender: "male" | "female" | "unknown";
  birthday: string | null;
  image_url: string | null;
  passport_number?: number | null;
  is_founding_member?: boolean;
};

const SPECIES_LABEL: Record<PassportCardData["pet_type"], { icon: string; label: string }> = {
  cat: { icon: "🐱", label: "貓咪" },
  dog: { icon: "🐶", label: "狗狗" },
  bird: { icon: "🦜", label: "鸚鵡／雀鳥" },
  other: { icon: "🐾", label: "其他寵物" },
};

const GENDER_LABEL: Record<PassportCardData["gender"], string> = {
  male: "男仔 ♂",
  female: "女仔 ♀",
  unknown: "未設定",
};

function formatNo(num?: number | null): string {
  if (typeof num !== "number" || !Number.isFinite(num) || num <= 0) return "No. ------";
  return `No. ${String(Math.floor(num)).padStart(6, "0")}`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

async function loadImageViaProxy(rawUrl: string): Promise<HTMLImageElement | null> {
  const clean = String(rawUrl || "").trim();
  if (!clean) return null;

  const decodeBlob = (blob: Blob) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const objUrl = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        reject(new Error("圖片解碼失敗"));
      };
      img.src = objUrl;
    });

  const candidates = /^https?:\/\//i.test(clean)
    ? [`/api/image-proxy?url=${encodeURIComponent(clean)}`, clean]
    : [clean];

  for (const src of candidates) {
    try {
      const res = await fetch(src, { cache: "no-store" });
      if (!res.ok) continue;
      const blob = await res.blob();
      if (blob.size === 0) continue;
      return await decodeBlob(blob);
    } catch {
      continue;
    }
  }
  return null;
}

export default function PetPassportCard({
  passport,
  compact = false,
}: {
  passport: PassportCardData;
  compact?: boolean;
}) {
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [downloading, setDownloading] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://www.daydaypethk.com";
  const publicUrl = `${origin}/passport/${encodeURIComponent(passport.id)}`;
  const species = SPECIES_LABEL[passport.pet_type] ?? SPECIES_LABEL.other;
  const speciesBreedText = [species.label, passport.breed].filter(Boolean).join(" · ");
  const passportNo = formatNo(passport.passport_number);
  const isFounding =
    typeof passport.is_founding_member === "boolean"
      ? passport.is_founding_member
      : typeof passport.passport_number === "number" &&
        passport.passport_number >= 1 &&
        passport.passport_number <= 300;
  const foundingShortNo =
    typeof passport.passport_number === "number" && passport.passport_number > 0
      ? `#${String(Math.floor(passport.passport_number)).padStart(3, "0")}`
      : "";

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(publicUrl, {
      width: 220,
      margin: 1,
      color: { dark: "#3b1d0a", light: "#ffffff" },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [publicUrl]);

  const buildCardCanvas = async (): Promise<HTMLCanvasElement> => {
    const W = 1200;
    const H = 750;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("瀏覽器不支援畫布匯出");

    // Card background gradient (warm orange-cream ID card)
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, "#FFF9F0");
    bgGrad.addColorStop(0.55, "#FFF0DB");
    bgGrad.addColorStop(1, "#FDE0BC");
    drawRoundedRect(ctx, 0, 0, W, H, 40);
    ctx.fillStyle = bgGrad;
    ctx.fill();

    // Subtle outer border
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#F59E0B";
    ctx.stroke();

    // Top warm orange header band
    ctx.save();
    drawRoundedRect(ctx, 0, 0, W, 128, 40);
    ctx.clip();
    const headerGrad = ctx.createLinearGradient(0, 0, W, 128);
    headerGrad.addColorStop(0, "#EA580C");
    headerGrad.addColorStop(1, "#F97316");
    ctx.fillStyle = headerGrad;
    ctx.fillRect(0, 0, W, 128);
    ctx.restore();

    // Flatten bottom corners of header band
    ctx.fillStyle = "#EA580C";
    ctx.fillRect(0, 92, W, 36);
    const headerFlat = ctx.createLinearGradient(0, 0, W, 0);
    headerFlat.addColorStop(0, "#EA580C");
    headerFlat.addColorStop(1, "#F97316");
    ctx.fillStyle = headerFlat;
    ctx.fillRect(0, 92, W, 36);

    // Header title text
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "900 38px 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
    ctx.fillText("🐾 日日寵 DayDayPet", 46, 62);
    ctx.font = "700 22px 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.fillText("HONG KONG PET PASSPORT · 香港毛孩電子護照", 46, 102);

    // Top-right Gold Founding Member badge (first 300 only)
    if (isFounding) {
      const bx = W - 360;
      const by = 22;
      const bw = 316;
      const bh = 84;
      const goldGrad = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
      goldGrad.addColorStop(0, "#FEF08A");
      goldGrad.addColorStop(0.5, "#FACC15");
      goldGrad.addColorStop(1, "#D97706");
      drawRoundedRect(ctx, bx, by, bw, bh, 20);
      ctx.fillStyle = goldGrad;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#FFFBEB";
      ctx.stroke();

      ctx.fillStyle = "#451A03";
      ctx.font = "900 25px 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
      ctx.fillText(`🏅 創站會員 ${foundingShortNo}`, bx + 22, by + 40);
      ctx.font = "800 16px 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
      ctx.fillStyle = "#78350F";
      ctx.fillText("FOUNDING MEMBER", bx + 24, by + 68);
    }

    // Left pet photo box
    const px = 48;
    const py = 172;
    const pw = 360;
    const ph = 460;
    drawRoundedRect(ctx, px, py, pw, ph, 28);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = "#FDBA74";
    ctx.stroke();

    const petImg = passport.image_url ? await loadImageViaProxy(passport.image_url) : null;
    ctx.save();
    drawRoundedRect(ctx, px + 6, py + 6, pw - 12, ph - 12, 22);
    ctx.clip();
    if (petImg) {
      // Soft background fill + uncropped contain so pet face/ears are never cut off
      ctx.fillStyle = "#FFF7ED";
      ctx.fillRect(px + 6, py + 6, pw - 12, ph - 12);
      const scale = Math.min((pw - 12) / petImg.width, (ph - 12) / petImg.height);
      const dw = petImg.width * scale;
      const dh = petImg.height * scale;
      ctx.drawImage(
        petImg,
        px + 6 + (pw - 12 - dw) / 2,
        py + 6 + (ph - 12 - dh) / 2,
        dw,
        dh,
      );
    } else {
      ctx.fillStyle = "#FFEDD5";
      ctx.fillRect(px + 6, py + 6, pw - 12, ph - 12);
      ctx.font = "120px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(species.icon, px + pw / 2, py + ph / 2 + 40);
      ctx.textAlign = "start";
    }
    ctx.restore();

    // Right info fields
    const ix = 448;
    let iy = 216;

    ctx.fillStyle = "#9A3412";
    ctx.font = "800 20px 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
    ctx.fillText("毛孩名字 PET NAME", ix, iy);
    iy += 56;

    ctx.fillStyle = "#1C1917";
    ctx.font = "900 52px 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
    ctx.fillText(passport.pet_name || "未命名毛孩", ix, iy);
    iy += 54;

    const rows: Array<[string, string]> = [
      ["物種／品種", speciesBreedText || "未填寫"],
      ["性別", GENDER_LABEL[passport.gender] || "未設定"],
      ["生日", passport.birthday || "未填寫"],
      ["護照編號", passportNo],
    ];

    for (const [label, val] of rows) {
      ctx.fillStyle = "#9A3412";
      ctx.font = "800 22px 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
      ctx.fillText(label, ix, iy);

      ctx.fillStyle = "#292524";
      ctx.font =
        label === "護照編號"
          ? "900 28px 'Courier New', monospace"
          : "800 28px 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
      ctx.fillText(val, ix + 150, iy);
      iy += 54;
    }

    // Bottom-right QR Code
    const qrUrl =
      qrDataUrl ||
      (await QRCode.toDataURL(publicUrl, {
        width: 240,
        margin: 1,
        color: { dark: "#3b1d0a", light: "#ffffff" },
      }));
    const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = qrUrl;
    });

    const qSize = 168;
    const qx = W - qSize - 48;
    const qy = H - qSize - 68;
    drawRoundedRect(ctx, qx - 10, qy - 10, qSize + 20, qSize + 20, 18);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#FDBA74";
    ctx.stroke();
    ctx.drawImage(qrImg, qx, qy, qSize, qSize);

    ctx.fillStyle = "#7C2D12";
    ctx.font = "800 17px 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("掃描查看毛孩護照", qx + qSize / 2, qy + qSize + 32);
    ctx.textAlign = "start";

    // Footer bar text
    ctx.fillStyle = "#9A3412";
    ctx.font = "700 20px 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
    ctx.fillText("www.daydaypethk.com · 香港毛孩身份紀錄", 48, H - 36);

    return canvas;
  };

  const showTempFeedback = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 3000);
  };

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const canvas = await buildCardCanvas();
      const safeName = (passport.pet_name || "pet").replace(/[^\w\u4e00-\u9fff-]/g, "_");
      const noTag = passport.passport_number ? `No${String(passport.passport_number).padStart(6, "0")}` : "card";
      const filename = `daydaypet-passport-${safeName}-${noTag}.png`;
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
      showTempFeedback("✅ 護照卡已下載（PNG）");
    } catch (err) {
      showTempFeedback(err instanceof Error ? `❌ ${err.message}` : "❌ 下載失敗，請稍後再試");
    } finally {
      setDownloading(false);
    }
  };

  const handleShare = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      const shareText = `🐾 呢個係「${passport.pet_name}」嘅日日寵毛孩電子護照（${passportNo}）${isFounding ? `🏅 創站會員 ${foundingShortNo}` : ""}！`;
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        try {
          const canvas = await buildCardCanvas();
          const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
          if (blob) {
            const file = new File([blob], `daydaypet-passport-${passport.id.slice(0, 8)}.png`, {
              type: "image/png",
            });
            if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
              await navigator.share({
                title: `${passport.pet_name} 的毛孩護照｜日日寵`,
                text: shareText,
                url: publicUrl,
                files: [file],
              });
              showTempFeedback("✅ 已開啟分享");
              return;
            }
          }
        } catch {
          // Fall through to link share
        }
        await navigator.share({
          title: `${passport.pet_name} 的毛孩護照｜日日寵`,
          text: shareText,
          url: publicUrl,
        });
        showTempFeedback("✅ 已開啟分享");
        return;
      }

      await navigator.clipboard.writeText(`${shareText}\n${publicUrl}`);
      showTempFeedback("✅ 已複製毛孩護照公開連結，可以直接貼上分享！");
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        try {
          await navigator.clipboard.writeText(publicUrl);
          showTempFeedback("✅ 已複製毛孩護照連結！");
        } catch {
          showTempFeedback("❌ 分享失敗，請先下載護照卡再手動分享");
        }
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Horizontal ID-Card Visual Preview (Warm Orange-Cream Theme) */}
      <div className="relative overflow-hidden rounded-3xl border-2 border-amber-400/90 bg-gradient-to-br from-[#FFF9F0] via-[#FFF0DB] to-[#FDE0BC] shadow-md">
        {/* Top orange stripe */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-orange-600 to-amber-500 px-4 py-2.5 text-white sm:px-5">
          <div className="min-w-0">
            <div className="text-sm font-black tracking-wide sm:text-base">
              🐾 日日寵 DayDayPet · 毛孩護照
            </div>
            <div className="text-[10px] font-bold tracking-wider text-orange-100">
              HONG KONG PET PASSPORT
            </div>
          </div>

          {isFounding ? (
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-amber-100 bg-gradient-to-r from-yellow-200 via-amber-300 to-amber-400 px-2.5 py-1 text-amber-950 shadow-sm">
              <span className="text-sm">🏅</span>
              <div className="leading-tight">
                <div className="text-[11px] font-black">
                  創站會員 {foundingShortNo}
                </div>
                <div className="text-[9px] font-extrabold tracking-wider text-amber-900">
                  FOUNDING MEMBER
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Body: Left photo + Right info + Bottom-right QR */}
        <div
          className={[
            "grid grid-cols-[112px_1fr] gap-3.5 p-4 sm:grid-cols-[152px_1fr] sm:gap-5 sm:p-5",
            compact ? "" : "",
          ].join(" ")}
        >
          {/* Left: Pet Photo */}
          <div className="relative flex aspect-[4/5] w-full items-center justify-center overflow-hidden rounded-2xl border-2 border-orange-300 bg-orange-50 shadow-inner">
            {passport.image_url ? (
              <>
                <img
                  src={passport.image_url}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-45 blur-md"
                />
                <img
                  src={passport.image_url}
                  alt={passport.pet_name}
                  className="relative z-10 h-full w-full object-contain"
                />
              </>
            ) : (
              <span className="text-5xl">{species.icon}</span>
            )}
          </div>

          {/* Right: Info + QR */}
          <div className="flex min-w-0 flex-col justify-between gap-2">
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-orange-800">
                毛孩名字 PET NAME
              </div>
              <div className="truncate text-xl font-black text-stone-900 sm:text-2xl">
                {passport.pet_name}
              </div>

              <div className="mt-2 space-y-1 text-xs font-bold text-stone-800 sm:text-sm">
                <div className="flex items-baseline gap-1.5">
                  <span className="shrink-0 text-[11px] font-extrabold text-orange-800">
                    物種／品種：
                  </span>
                  <span className="truncate">{speciesBreedText || "未填寫"}</span>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="shrink-0 text-[11px] font-extrabold text-orange-800">
                    性別：
                  </span>
                  <span>{GENDER_LABEL[passport.gender] || "未設定"}</span>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="shrink-0 text-[11px] font-extrabold text-orange-800">
                    生日：
                  </span>
                  <span>{passport.birthday || "未填寫"}</span>
                </div>
              </div>
            </div>

            {/* Bottom row: Passport Number + QR Code */}
            <div className="mt-1 flex items-end justify-between gap-2 border-t border-orange-200/80 pt-2">
              <div className="min-w-0">
                <div className="text-[10px] font-extrabold text-orange-800">護照編號</div>
                <div className="font-mono text-sm font-black tracking-tight text-stone-900 sm:text-base">
                  {passportNo}
                </div>
              </div>
              {qrDataUrl ? (
                <div className="shrink-0 rounded-xl border border-orange-200 bg-white p-1 shadow-sm">
                  <img
                    src={qrDataUrl}
                    alt={`${passport.pet_name} 護照 QR Code`}
                    className="h-14 w-14 sm:h-16 sm:w-16"
                  />
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {/* Download & Share Actions */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={downloading}
          onClick={() => void handleDownload()}
          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl bg-orange-600 px-4 py-2.5 text-sm font-black text-white shadow-sm transition hover:bg-orange-700 disabled:opacity-60"
        >
          {downloading ? "⏳ 生成護照卡中…" : "📥 下載護照卡"}
        </button>
        <button
          type="button"
          disabled={sharing}
          onClick={() => void handleShare()}
          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl border border-orange-300 bg-white px-4 py-2.5 text-sm font-black text-orange-900 shadow-sm transition hover:bg-orange-50 disabled:opacity-60"
        >
          {sharing ? "分享中…" : "📤 分享"}
        </button>
      </div>
      {feedback ? (
        <div className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 ring-1 ring-amber-200">
          {feedback}
        </div>
      ) : null}
    </div>
  );
}
