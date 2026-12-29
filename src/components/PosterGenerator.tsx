"use client";

import { useEffect, useMemo, useRef, useState } from "react";

export type PetFormValues = {
  petName: string;
  location: string;
  lostTime: string;
  features: string;
  phone: string;
  petImage: string;
  mapSnapshotUrl: string;
  qrUrl: string;
  caseType?: string | null;
};

function isFindOwnerPoster(caseType?: string | null): boolean {
  const norm = String(caseType || "").trim().toLowerCase();
  return (
    norm === "found_rescued" ||
    norm === "spotted_unrescued" ||
    norm === "found" ||
    norm === "rescued" ||
    norm === "sighting"
  );
}

type PosterGeneratorProps = {
  open: boolean;
  initialValues: PetFormValues;
  onClose: () => void;
};

function sanitizeFileName(name: string) {
  return name.replace(/[\\/:*?"<>|]/g, "_").replace(/\s+/g, " ").trim();
}

function buildQrImageUrl(qrUrl: string) {
  return `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent(
    qrUrl,
  )}`;
}

async function fetchProxiedBlob(url: string) {
  const res = await fetch(`/api/image-proxy?url=${encodeURIComponent(url)}`);
  if (!res.ok) {
    let details = "";
    try {
      details = await res.text();
    } catch {}
    throw new Error(`image-proxy failed (${res.status})${details ? `: ${details}` : ""}`);
  }
  return await res.blob();
}

async function loadBitmapAny(src: string): Promise<ImageBitmap | null> {
  const clean = String(src || "").trim();
  if (!clean) return null;
  if (clean.startsWith("data:")) {
    try {
      const blob = await (await fetch(clean)).blob();
      return await createImageBitmap(blob);
    } catch {
      return null;
    }
  }
  try {
    const res = await fetch(clean, { mode: "cors" });
    if (!res.ok) throw new Error(`fetch failed (${res.status})`);
    const blob = await res.blob();
    if (!blob.type.startsWith("image/")) throw new Error("not an image");
    return await createImageBitmap(blob);
  } catch {
    try {
      const blob = await fetchProxiedBlob(clean);
      if (!blob.type.startsWith("image/")) return null;
      return await createImageBitmap(blob);
    } catch {
      return null;
    }
  }
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function bottomRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  if (rr === 0) {
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.closePath();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y);
  ctx.closePath();
}

function drawPetHeroPhoto(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const sized = img as { width?: number; height?: number };
  const iw = sized.width ?? w;
  const ih = sized.height ?? h;

  ctx.save();
  roundedRectPath(ctx, x, y, w, h, r);
  ctx.clip();

  // Soft blurred full-bleed backdrop so portrait/square photos never have harsh empty bars
  const coverScale = Math.max(w / iw, h / ih);
  const csw = w / coverScale;
  const csh = h / coverScale;
  const csx = (iw - csw) / 2;
  const csy = (ih - csh) / 2;

  ctx.save();
  ctx.filter = "blur(18px) brightness(0.92)";
  ctx.drawImage(img, csx, csy, csw, csh, x - 20, y - 20, w + 40, h + 40);
  ctx.restore();

  ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
  ctx.fillRect(x, y, w, h);

  // Full uncropped pet photo centered (object-contain) so the pet's face/head is NEVER cut off
  const containScale = Math.min(w / iw, h / ih);
  const dw = iw * containScale;
  const dh = ih * containScale;
  const dx = x + (w - dw) / 2;
  const dy = y + (h - dh) / 2;

  ctx.save();
  ctx.shadowColor = "rgba(15,23,42,0.22)";
  ctx.shadowBlur = 18;
  ctx.drawImage(img, 0, 0, iw, ih, dx, dy, dw, dh);
  ctx.restore();

  ctx.restore();
}

function ellipsize(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const suffix = "…";
  let t = text;
  while (t.length > 0 && ctx.measureText(t + suffix).width > maxWidth) {
    t = t.slice(0, -1);
  }
  return t + suffix;
}


type PosterAssets = {
  photo: ImageBitmap | null;
  qr: ImageBitmap | null;
};

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const clean = text.replace(/\r?\n/g, " ").replace(/\s+/g, " ").trim();
  if (!clean) return ["—"];
  const chars = Array.from(clean);
  const lines: string[] = [];
  let current = "";
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    const next = current + ch;
    if (ctx.measureText(next).width > maxWidth && current.length > 0) {
      lines.push(current);
      if (lines.length >= maxLines) {
        const last = lines[lines.length - 1];
        lines[lines.length - 1] = ellipsize(ctx, last, maxWidth - 10);
        return lines;
      }
      current = ch;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

function isUsablePhone(raw: string) {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/^(n\/a|na|none|null|undefined|-|—|無|沒有)$/i.test(trimmed)) return false;
  return true;
}

function drawPawPrint(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  angleRad: number,
  color: string,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angleRad);
  ctx.fillStyle = color;

  // Main palm pad
  ctx.beginPath();
  ctx.ellipse(0, size * 0.24, size * 0.38, size * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Four toe beans
  const toes: Array<[number, number, number, number, number]> = [
    [-size * 0.42, -size * 0.08, size * 0.14, size * 0.19, -0.35],
    [-size * 0.16, -size * 0.34, size * 0.14, size * 0.2, -0.12],
    [size * 0.16, -size * 0.34, size * 0.14, size * 0.2, 0.12],
    [size * 0.42, -size * 0.08, size * 0.14, size * 0.19, 0.35],
  ];
  for (const [tx, ty, rx, ry, rot] of toes) {
    ctx.beginPath();
    ctx.ellipse(tx, ty, rx, ry, rot, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPoster(ctx: CanvasRenderingContext2D, v: PetFormValues, a: PosterAssets) {
  const W = 794;
  const H = 1123;
  const pad = 44;
  const fontStack = '"Noto Sans TC", "PingFang HK", "Microsoft JhengHei", Arial, sans-serif';

  // 1. Clean warm-white background (no noisy stripes)
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "#fffdfb";
  ctx.fillRect(0, 0, W, H);

  // 2. Warm Apricot-Cream Editorial Header (matching DayDayPet /adopt & /shop palette)
  const headerH = 160;
  const headerGrad = ctx.createLinearGradient(0, 0, W, headerH);
  headerGrad.addColorStop(0, "#fff1e2");
  headerGrad.addColorStop(0.65, "#fff8f0");
  headerGrad.addColorStop(1, "#ecfdf5");
  ctx.fillStyle = headerGrad;
  ctx.fillRect(0, 0, W, headerH);

  // Subtle warm orange accent strip at very top edge
  ctx.fillStyle = "#f97316";
  ctx.fillRect(0, 0, W, 7);

  // Decorative vector pet paw prints flanking the title symmetrically
  drawPawPrint(ctx, 88, 92, 42, -0.28, "rgba(234, 88, 12, 0.16)");
  drawPawPrint(ctx, 150, 48, 22, 0.22, "rgba(249, 115, 22, 0.22)");
  drawPawPrint(ctx, 148, 128, 18, -0.15, "rgba(234, 88, 12, 0.15)");

  drawPawPrint(ctx, W - 88, 92, 42, 0.28, "rgba(16, 185, 129, 0.16)");
  drawPawPrint(ctx, W - 150, 48, 22, -0.22, "rgba(5, 150, 105, 0.20)");
  drawPawPrint(ctx, W - 148, 128, 18, 0.15, "rgba(16, 185, 129, 0.15)");

  const findOwner = isFindOwnerPoster(v.caseType);

  // Warm orange SOS pill badge centered at top
  const badgeText = findOwner ? "SOS · 緊急尋主人" : "SOS · 緊急協尋";
  ctx.font = `900 16px ${fontStack}`;
  const badgeW = ctx.measureText(badgeText).width + 36;
  const badgeH = 30;
  const badgeX = (W - badgeW) / 2;
  const badgeY = 22;
  ctx.fillStyle = "#ffedd5";
  ctx.strokeStyle = "#fdba74";
  ctx.lineWidth = 1.5;
  roundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 999);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#c2410c";
  ctx.fillText(badgeText, W / 2, badgeY + badgeH / 2 + 1);

  // Giant ultra-crisp charcoal title
  ctx.textBaseline = "top";
  ctx.fillStyle = "#0f172a";
  ctx.font = `900 58px ${fontStack}`;
  ctx.fillText(findOwner ? "緊急尋主人啟事" : "緊 急 尋 寵 啟 事", W / 2, 60);

  // Clean muted subtitle
  ctx.fillStyle = "#475569";
  ctx.font = `700 17px ${fontStack}`;
  ctx.fillText(
    findOwner ? "FOUND PET · 幫毛孩搵返主人" : "LOST PET · 請街坊幫忙留意及轉發",
    W / 2,
    128,
  );

  // Soft warm border separating header from photo
  ctx.fillStyle = "#fed7aa";
  ctx.fillRect(0, headerH - 2, W, 2);

  // 3. Large Hero Photo Frame
  const photoX = pad;
  const photoY = headerH + 28;
  const photoW = W - pad * 2;
  const photoH = 420;

  ctx.save();
  ctx.shadowColor = "rgba(15,23,42,0.14)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = "#ffffff";
  roundedRectPath(ctx, photoX, photoY, photoW, photoH, 24);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 2;
  roundedRectPath(ctx, photoX, photoY, photoW, photoH, 24);
  ctx.stroke();
  ctx.restore();

  if (a.photo) {
    drawPetHeroPhoto(ctx, a.photo, photoX + 10, photoY + 10, photoW - 20, photoH - 20, 18);
  }

  // 4. Prominent Pet Name Title with Warm Orange Left Accent Bar
  const nameY = photoY + photoH + 22;
  const nameH = 52;
  ctx.save();
  ctx.fillStyle = "#ea580c";
  roundedRectPath(ctx, pad, nameY + 4, 9, nameH - 8, 999);
  ctx.fill();

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#0f172a";
  ctx.font = `900 40px ${fontStack}`;
  const petNameText = v.petName.trim() || (findOwner ? "待尋主人毛孩" : "走失毛孩");
  ctx.fillText(ellipsize(ctx, petNameText, W - pad * 2 - 26), pad + 22, nameY + nameH / 2);
  ctx.restore();

  const formatLostTime = (timeStr: string) => {
    if (!timeStr) return "";
    try {
      const date = new Date(timeStr);
      if (!Number.isFinite(date.getTime())) return String(timeStr);

      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Hong_Kong",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).formatToParts(date);

      const pick = (type: Intl.DateTimeFormatPartTypes) =>
        parts.find((p) => p.type === type)?.value ?? "";

      const yyyy = pick("year");
      const mm = pick("month");
      const dd = pick("day");
      const hh = pick("hour");
      const min = pick("minute");

      if (!yyyy || !mm || !dd || !hh || !min) return String(timeStr);
      return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
    } catch {
      return String(timeStr);
    }
  };

  // 5. Two-Column High-Contrast Location & Time Cards
  const gridY = nameY + nameH + 16;
  const gridGap = 16;
  const colHalfW = Math.floor((W - pad * 2 - gridGap) / 2);
  const gridH = 98;

  const drawMetaBox = (x: number, label: string, value: string) => {
    ctx.save();
    ctx.fillStyle = "#f8fafc";
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 2;
    roundedRectPath(ctx, x, gridY, colHalfW, gridH, 16);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#ea580c";
    ctx.font = `900 18px ${fontStack}`;
    ctx.fillText(label, x + 18, gridY + 14);

    ctx.fillStyle = "#0f172a";
    ctx.font = `800 24px ${fontStack}`;
    const lines = wrapTextLines(ctx, value, colHalfW - 36, 2);
    lines.forEach((ln, i) => {
      ctx.fillText(ln, x + 18, gridY + 42 + i * 28);
    });
    ctx.restore();
  };

  drawMetaBox(pad, "📍 走失 / 發現地點", v.location || "香港");
  drawMetaBox(pad + colHalfW + gridGap, "⏰ 走失 / 發現時間", formatLostTime(v.lostTime) || "—");

  // 6. Highlighted Features / Story Card
  const featY = gridY + gridH + 16;
  const featH = 140;
  const featW = W - pad * 2;

  ctx.save();
  ctx.fillStyle = "#fff7ed";
  ctx.strokeStyle = "#fed7aa";
  ctx.lineWidth = 2;
  roundedRectPath(ctx, pad, featY, featW, featH, 18);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#c2410c";
  ctx.font = `900 18px ${fontStack}`;
  ctx.fillText("✨ 毛孩特徵與重要詳情", pad + 20, featY + 14);

  ctx.fillStyle = "#1e293b";
  ctx.font = `700 22px ${fontStack}`;
  const featureLines = wrapTextLines(ctx, v.features, featW - 40, 3);
  featureLines.forEach((ln, i) => {
    ctx.fillText(ln, pad + 20, featY + 44 + i * 30);
  });
  ctx.restore();

  // 7. Unified Full-Width Deep Slate Footer with Warm Orange Accent & Floating White QR Card
  const barH = 172;
  const barY = H - barH;

  ctx.save();
  bottomRoundedRectPath(ctx, 0, barY, W, barH, 0);
  ctx.clip();

  const barGrad = ctx.createLinearGradient(0, barY, W, barY + barH);
  barGrad.addColorStop(0, "#0f172a");
  barGrad.addColorStop(1, "#1e293b");
  ctx.fillStyle = barGrad;
  ctx.fillRect(0, barY, W, barH);

  // Matching warm orange accent bar on top of footer
  ctx.fillStyle = "#f97316";
  ctx.fillRect(0, barY, W, 5);

  // Floating white QR card on right
  const qrCardW = 148;
  const qrCardH = 144;
  const qrCardX = W - pad - qrCardW;
  const qrCardY = barY + Math.round((barH - qrCardH) / 2) + 2;

  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.22)";
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = "#ffffff";
  roundedRectPath(ctx, qrCardX, qrCardY, qrCardW, qrCardH, 16);
  ctx.fill();
  ctx.restore();

  const qrSize = 104;
  const qrX = qrCardX + Math.round((qrCardW - qrSize) / 2);
  const qrY = qrCardY + 10;
  ctx.imageSmoothingEnabled = false;
  if (a.qr) {
    ctx.drawImage(a.qr, qrX, qrY, qrSize, qrSize);
  }

  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#0f172a";
  ctx.font = `900 ${findOwner ? 12 : 14}px ${fontStack}`;
  ctx.fillText(
    findOwner ? "長按或掃描聯絡報料人" : "掃描提供線索",
    qrCardX + qrCardW / 2,
    qrY + qrSize + 8,
  );

  // Left-aligned clean contact typography
  const textX = pad;
  const maxLeftW = qrCardX - pad - 28;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";

  const hasPhone = isUsablePhone(v.phone);
  if (hasPhone) {
    ctx.fillStyle = "#fdba74";
    ctx.font = `800 20px ${fontStack}`;
    ctx.fillText(
      findOwner ? "你係佢嘅主人？請即致電或 WhatsApp" : "發現蹤影？請即致電或 WhatsApp",
      textX,
      barY + 26,
    );

    const phoneText = v.phone.trim();
    const phoneFontPx = phoneText.length > 13 ? 38 : 50;
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${phoneFontPx}px ${fontStack}`;
    ctx.fillText(ellipsize(ctx, phoneText, maxLeftW), textX, barY + 56);
  } else {
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${findOwner ? 30 : 36}px ${fontStack}`;
    ctx.fillText(
      findOwner ? "你係佢嘅主人？請掃描右方 QR Code" : "發現蹤影？請掃描右方 QR Code",
      textX,
      barY + (findOwner ? 34 : 30),
    );

    ctx.fillStyle = "#fdba74";
    ctx.font = `800 22px ${fontStack}`;
    ctx.fillText(
      findOwner ? "線上聯絡報料人 · 認領返你嘅毛孩" : "即時回報目擊位置 · 線上聯絡報料人",
      textX,
      barY + 82,
    );
  }

  // Clean subtle divider & brand credit
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.fillRect(textX, barY + 124, maxLeftW, 1.5);

  ctx.fillStyle = "rgba(255,255,255,0.88)";
  ctx.font = `700 15px ${fontStack}`;
  ctx.fillText("日日寵 DayDayPet  ·  香港走失毛孩互助地圖", textX, barY + 136);

  ctx.restore();
}

async function renderPoster(canvas: HTMLCanvasElement, values: PetFormValues) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas context");

  const [photo, qr] = await Promise.all([
    loadBitmapAny(values.petImage),
    loadBitmapAny(buildQrImageUrl(values.qrUrl)),
  ]);
  drawPoster(ctx, values, { photo, qr });
}

function drawStoryCanvas(ctx: CanvasRenderingContext2D, v: PetFormValues, a: PosterAssets) {
  const W = 1080;
  const H = 1920;
  const pad = 64;
  const fontStack = '"Noto Sans TC", "PingFang HK", "Microsoft JhengHei", Arial, sans-serif';

  // Full warm apricot-cream-to-mint vertical canvas (9:16 IG Story / WhatsApp friendly)
  ctx.clearRect(0, 0, W, H);
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, "#fff1e2");
  bgGrad.addColorStop(0.55, "#fffaf5");
  bgGrad.addColorStop(1, "#ecfdf5");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Top orange accent strip
  ctx.fillStyle = "#f97316";
  ctx.fillRect(0, 0, W, 14);

  // Decorative vector paw prints flanking header
  drawPawPrint(ctx, 118, 165, 58, -0.28, "rgba(234, 88, 12, 0.16)");
  drawPawPrint(ctx, 200, 95, 30, 0.22, "rgba(249, 115, 22, 0.22)");
  drawPawPrint(ctx, W - 118, 165, 58, 0.28, "rgba(16, 185, 129, 0.16)");
  drawPawPrint(ctx, W - 200, 95, 30, -0.22, "rgba(5, 150, 105, 0.20)");

  const findOwner = isFindOwnerPoster(v.caseType);

  // SOS Pill
  const badgeText = findOwner
    ? "SOS · 緊急尋主人 · 請幫手轉發 Story"
    : "SOS · 緊急協尋 · 請幫手轉發 Story";
  ctx.font = `900 24px ${fontStack}`;
  const badgeW = ctx.measureText(badgeText).width + 56;
  const badgeH = 48;
  const badgeX = (W - badgeW) / 2;
  const badgeY = 58;
  ctx.fillStyle = "#ffedd5";
  ctx.strokeStyle = "#fdba74";
  ctx.lineWidth = 2.5;
  roundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 999);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#c2410c";
  ctx.fillText(badgeText, W / 2, badgeY + badgeH / 2 + 1);

  // Giant Crisp Title
  ctx.textBaseline = "top";
  ctx.fillStyle = "#0f172a";
  ctx.font = `900 84px ${fontStack}`;
  ctx.fillText(findOwner ? "緊急尋主人啟事" : "緊 急 尋 寵 啟 事", W / 2, 126);

  ctx.fillStyle = "#475569";
  ctx.font = `700 26px ${fontStack}`;
  ctx.fillText(
    findOwner ? "FOUND PET · 幫毛孩搵返主人" : "LOST PET · 請香港街坊幫忙留意",
    W / 2,
    228,
  );

  // Large Square-ish Uncropped Pet Photo Hero
  const photoX = pad;
  const photoY = 286;
  const photoW = W - pad * 2;
  const photoH = 740;

  ctx.save();
  ctx.shadowColor = "rgba(15,23,42,0.16)";
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = "#ffffff";
  roundedRectPath(ctx, photoX, photoY, photoW, photoH, 36);
  ctx.fill();
  ctx.restore();

  if (a.photo) {
    drawPetHeroPhoto(ctx, a.photo, photoX + 14, photoY + 14, photoW - 28, photoH - 28, 26);
  }

  // Pet Name with orange left bar
  const nameY = photoY + photoH + 38;
  const nameH = 66;
  ctx.save();
  ctx.fillStyle = "#ea580c";
  roundedRectPath(ctx, pad, nameY + 6, 12, nameH - 12, 999);
  ctx.fill();

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#0f172a";
  ctx.font = `900 54px ${fontStack}`;
  ctx.fillText(
    ellipsize(ctx, v.petName.trim() || (findOwner ? "待尋主人毛孩" : "走失毛孩"), W - pad * 2 - 36),
    pad + 30,
    nameY + nameH / 2,
  );
  ctx.restore();

  // 2-Column Location & Time
  const gridY = nameY + nameH + 26;
  const gridGap = 24;
  const colHalfW = Math.floor((W - pad * 2 - gridGap) / 2);
  const gridH = 138;

  const formatTimeShort = (timeStr: string) => {
    if (!timeStr) return "—";
    try {
      const d = new Date(timeStr);
      if (!Number.isFinite(d.getTime())) return String(timeStr);
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Hong_Kong",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).formatToParts(d);
      const pick = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value ?? "";
      return `${pick("year")}-${pick("month")}-${pick("day")} ${pick("hour")}:${pick("minute")}`;
    } catch {
      return String(timeStr);
    }
  };

  const drawBox = (x: number, label: string, val: string) => {
    ctx.save();
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 2.5;
    roundedRectPath(ctx, x, gridY, colHalfW, gridH, 24);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#ea580c";
    ctx.font = `900 24px ${fontStack}`;
    ctx.fillText(label, x + 26, gridY + 20);

    ctx.fillStyle = "#0f172a";
    ctx.font = `800 32px ${fontStack}`;
    const lines = wrapTextLines(ctx, val, colHalfW - 52, 2);
    lines.forEach((ln, i) => ctx.fillText(ln, x + 26, gridY + 58 + i * 38));
    ctx.restore();
  };

  drawBox(pad, "📍 走失 / 發現地點", v.location || "香港");
  drawBox(pad + colHalfW + gridGap, "⏰ 走失 / 發現時間", formatTimeShort(v.lostTime));

  // Features Card
  const featY = gridY + gridH + 24;
  const featH = 220;
  const featW = W - pad * 2;
  ctx.save();
  ctx.fillStyle = "#fff7ed";
  ctx.strokeStyle = "#fed7aa";
  ctx.lineWidth = 2.5;
  roundedRectPath(ctx, pad, featY, featW, featH, 24);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#c2410c";
  ctx.font = `900 24px ${fontStack}`;
  ctx.fillText("✨ 毛孩特徵與重要詳情", pad + 28, featY + 22);

  ctx.fillStyle = "#1e293b";
  ctx.font = `700 30px ${fontStack}`;
  const featLines = wrapTextLines(ctx, String(v.features || "請掃描下方 QR Code 查看詳情"), featW - 56, 3);
  featLines.forEach((ln, i) => ctx.fillText(ln, pad + 28, featY + 64 + i * 44));
  ctx.restore();

  // Deep Slate Footer with Floating White QR Card
  const barH = 270;
  const barY = H - barH;
  ctx.save();
  const barGrad = ctx.createLinearGradient(0, barY, W, H);
  barGrad.addColorStop(0, "#0f172a");
  barGrad.addColorStop(1, "#1e293b");
  ctx.fillStyle = barGrad;
  ctx.fillRect(0, barY, W, barH);

  ctx.fillStyle = "#f97316";
  ctx.fillRect(0, barY, W, 8);

  const qrCardW = 210;
  const qrCardH = 210;
  const qrCardX = W - pad - qrCardW;
  const qrCardY = barY + Math.round((barH - qrCardH) / 2) + 4;
  ctx.fillStyle = "#ffffff";
  roundedRectPath(ctx, qrCardX, qrCardY, qrCardW, qrCardH, 24);
  ctx.fill();

  const qrSize = 152;
  const qrX = qrCardX + Math.round((qrCardW - qrSize) / 2);
  const qrY = qrCardY + 14;
  ctx.imageSmoothingEnabled = false;
  if (a.qr) {
    ctx.drawImage(a.qr, qrX, qrY, qrSize, qrSize);
  }

  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#0f172a";
  ctx.font = `900 ${findOwner ? 18 : 20}px ${fontStack}`;
  ctx.fillText(
    findOwner ? "長按或掃描聯絡報料人" : "長按或掃描提供線索",
    qrCardX + qrCardW / 2,
    qrY + qrSize + 10,
  );

  const textX = pad;
  const maxLeftW = qrCardX - pad - 36;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";

  if (isUsablePhone(v.phone)) {
    ctx.fillStyle = "#fdba74";
    ctx.font = `800 28px ${fontStack}`;
    ctx.fillText(
      findOwner ? "你係佢嘅主人？請即致電或 WhatsApp" : "發現蹤影？請即致電或 WhatsApp",
      textX,
      barY + 42,
    );

    ctx.fillStyle = "#ffffff";
    ctx.font = `900 66px ${fontStack}`;
    ctx.fillText(ellipsize(ctx, v.phone.trim(), maxLeftW), textX, barY + 86);
  } else {
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${findOwner ? 38 : 46}px ${fontStack}`;
    ctx.fillText(
      findOwner ? "你係佢嘅主人？請掃描右方 QR Code" : "發現蹤影？請掃描右方 QR Code",
      textX,
      barY + (findOwner ? 50 : 46),
    );

    ctx.fillStyle = "#fdba74";
    ctx.font = `800 30px ${fontStack}`;
    ctx.fillText(
      findOwner ? "線上聯絡報料人 · 認領返你嘅毛孩" : "即時回報目擊位置 · 線上聯絡報料人",
      textX,
      barY + 114,
    );
  }

  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.fillRect(textX, barY + 188, maxLeftW, 2);

  ctx.fillStyle = "rgba(255,255,255,0.88)";
  ctx.font = `700 22px ${fontStack}`;
  ctx.fillText("日日寵 DayDayPet  ·  香港走失毛孩互助地圖", textX, barY + 208);
  ctx.restore();
}

export async function downloadStoryPng(values: PetFormValues) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas context");

  const [photo, qr] = await Promise.all([
    loadBitmapAny(values.petImage),
    loadBitmapAny(buildQrImageUrl(values.qrUrl)),
  ]);
  drawStoryCanvas(ctx, values, { photo, qr });

  const blob = await Promise.race([
    new Promise<Blob | null>((resolve) => {
      try {
        canvas.toBlob(resolve, "image/png");
      } catch {
        resolve(null);
      }
    }),
    new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000)),
  ]);
  const filename = `${isFindOwnerPoster(values.caseType) ? "尋主人Story轉發圖" : "尋寵Story轉發圖"}_${sanitizeFileName(values.petName || "未命名")}.png`;
  const link = document.createElement("a");
  link.download = filename;
  link.rel = "noopener";
  if (blob) {
    const url = URL.createObjectURL(blob);
    link.href = url;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  } else {
    let dataUrl = "";
    try {
      dataUrl = canvas.toDataURL("image/png");
    } catch {
      dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    }
    if (!dataUrl || !dataUrl.startsWith("data:image/")) {
      throw new Error("瀏覽器未能匯出圖片，請嘗試長按截圖或改用 A4 PDF 下載。");
    }
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}

export async function downloadPosterPdf(values: PetFormValues) {
  const { jsPDF } = await import("jspdf");
  const canvas = document.createElement("canvas");
  canvas.width = 794;
  canvas.height = 1123;
  await renderPoster(canvas, values);
  const imgData = canvas.toDataURL("image/png");
  const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  pdf.addImage(imgData, "PNG", 0, 0, 210, 297);
  pdf.save(`${isFindOwnerPoster(values.caseType) ? "尋主人街招" : "尋寵街招"}_${sanitizeFileName(values.petName || "未命名")}.pdf`);
}

export default function PosterGenerator({ open, initialValues, onClose }: PosterGeneratorProps) {
  const [values, setValues] = useState<PetFormValues>(initialValues);
  const [isDownloading, setIsDownloading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderSeqRef = useRef(0);

  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => setValues(initialValues));
  }, [open, initialValues]);

  const qrPreviewUrl = useMemo(() => buildQrImageUrl(values.qrUrl), [values.qrUrl]);

  useEffect(() => {
    if (!open) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;

    canvas.width = 794;
    canvas.height = 1123;
    setPreviewError(null);

    const seq = ++renderSeqRef.current;
    renderPoster(canvas, values).catch(() => {
      if (seq !== renderSeqRef.current) return;
      setPreviewError("預覽載入失敗（圖片網址可能不支援跨域）。建議改用上傳圖片或使用允許的圖片網址。");
    });
  }, [open, values]);

  const onPickImage: React.ChangeEventHandler<HTMLInputElement> = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      if (!result) return;
      setValues((prev) => ({ ...prev, petImage: result }));
    };
    reader.readAsDataURL(file);
  };

  const downloadPdf = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      await downloadPosterPdf(values);
    } catch {
      alert("下載失敗，請稍後再試。");
    } finally {
      setIsDownloading(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[2000]">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="absolute inset-0 overflow-auto p-4">
        <div className="mx-auto w-full max-w-6xl overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-black/10">
          <div className="flex items-center justify-between border-b border-zinc-200/70 px-5 py-4">
            <div className="text-base font-black tracking-tight text-zinc-900">
              🚨 生成尋寵街招 PDF
            </div>
            <button
              onClick={onClose}
              className="rounded-xl bg-zinc-100 px-3 py-2 text-sm font-bold text-zinc-900 hover:bg-zinc-200"
            >
              ❌ 關閉
            </button>
          </div>

          <div className="grid grid-cols-1 gap-0 lg:grid-cols-12">
            <div className="border-b border-zinc-200/70 p-5 lg:col-span-5 lg:border-b-0 lg:border-r">
              <div className="text-sm font-bold text-zinc-900">尋寵啟事資料輸入</div>
              <div className="mt-4 grid grid-cols-1 gap-4">
                <Field label="寵物名字">
                  <input
                    value={values.petName}
                    onChange={(e) => setValues((p) => ({ ...p, petName: e.target.value }))}
                    className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-base font-medium text-zinc-900 outline-none focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
                  />
                </Field>

                <Field label="走失/目擊地點（文字）">
                  <input
                    value={values.location}
                    onChange={(e) => setValues((p) => ({ ...p, location: e.target.value }))}
                    className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-base font-medium text-zinc-900 outline-none focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
                  />
                </Field>

                <Field label="走失/目擊時間">
                  <input
                    value={values.lostTime}
                    onChange={(e) => setValues((p) => ({ ...p, lostTime: e.target.value }))}
                    className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-base font-medium text-zinc-900 outline-none focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
                  />
                </Field>

                <Field label="毛孩特徵">
                  <textarea
                    value={values.features}
                    onChange={(e) => setValues((p) => ({ ...p, features: e.target.value }))}
                    rows={4}
                    className="w-full resize-none rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-base font-medium text-zinc-900 outline-none focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
                  />
                </Field>

                <Field label="聯絡電話">
                  <input
                    value={values.phone}
                    onChange={(e) => setValues((p) => ({ ...p, phone: e.target.value }))}
                    className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-base font-medium text-zinc-900 outline-none focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
                  />
                </Field>

                <Field label="地圖圖片網址（海報中間地圖）">
                  <input
                    value={values.mapSnapshotUrl}
                    onChange={(e) =>
                      setValues((p) => ({ ...p, mapSnapshotUrl: e.target.value }))
                    }
                    className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-sm font-medium text-zinc-900 outline-none focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
                  />
                </Field>

                <Field label="QR Code 網址（掃描落地頁）">
                  <input
                    value={values.qrUrl}
                    onChange={(e) => setValues((p) => ({ ...p, qrUrl: e.target.value }))}
                    className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-sm font-medium text-zinc-900 outline-none focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10"
                  />
                  <div className="mt-2 break-all text-xs text-zinc-500">{qrPreviewUrl}</div>
                </Field>

                <Field label="上傳寵物照片">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={onPickImage}
                    className="block w-full text-sm text-zinc-700 file:mr-3 file:rounded-lg file:border-0 file:bg-zinc-900 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-white"
                  />
                </Field>

                <button
                  onClick={downloadPdf}
                  disabled={isDownloading}
                  className="mt-2 inline-flex w-full items-center justify-center rounded-2xl bg-red-600 px-4 py-3 text-base font-black text-white shadow-sm ring-1 ring-red-600/20 transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {isDownloading ? "📥 生成中…" : "📥 下載 A4 高清 PDF"}
                </button>
              </div>
            </div>

            <div className="p-5 lg:col-span-7">
              <div className="flex items-center justify-between">
                <div className="text-sm font-bold text-zinc-900">A4 海報即時預覽</div>
                <div className="text-xs font-medium text-zinc-500">794 × 1123 px</div>
              </div>

              <div className="mt-3 overflow-hidden rounded-2xl bg-zinc-950 ring-1 ring-black/10">
                <div className="w-full p-3">
                  <canvas
                    ref={previewCanvasRef}
                    className="block h-auto w-full rounded-xl bg-white shadow-xl"
                    style={{ aspectRatio: "794 / 1123" }}
                  />
                </div>
              </div>

              {previewError ? (
                <div className="mt-3 rounded-xl bg-red-600/10 p-3 text-sm text-red-700 ring-1 ring-red-600/20">
                  {previewError}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <div className="mb-1 text-sm font-bold text-zinc-900">{label}</div>
      {children}
    </label>
  );
}
