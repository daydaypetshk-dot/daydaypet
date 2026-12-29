"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { SiteFooter } from "@/components/SiteFooterNotice";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";
import { DISTRICTS_HK } from "@/lib/pets/district";

type MatchDirection = "found_to_lost" | "lost_to_found";
type SpeciesChoice = "all" | "cat" | "dog" | "bird" | "other";

type MatchCandidate = {
  id: string;
  pet_name: string;
  pet_type: string;
  breed: string | null;
  case_type: string;
  district: string | null;
  location: string;
  lost_time: string;
  image_url: string;
  tier: "high" | "medium" | "low";
  similarity_label: "特徵好相似" | "有啲相似" | "僅供參考";
};

const SPECIES_OPTIONS: Array<{ key: SpeciesChoice; label: string }> = [
  { key: "all", label: "不限物種" },
  { key: "cat", label: "🐱 貓" },
  { key: "dog", label: "🐶 狗" },
  { key: "bird", label: "🦜 雀鳥" },
  { key: "other", label: "🐹 其他" },
];

const DISCLAIMER_TEXT =
  "配對結果只係按相片特徵估算，唔代表一定係同一隻毛孩，請逐宗睇清楚相片同特徵再確認。";

function formatDisplayDate(raw?: string | null): string {
  const s = String(raw || "").trim();
  if (!s) return "未提供日期";
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s.slice(0, 10);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const pick = (t: string) => parts.find((p) => p.type === t)?.value || "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

function getTierBadgeClass(tier: MatchCandidate["tier"]): string {
  if (tier === "high") {
    return "bg-emerald-600 text-white";
  }
  if (tier === "medium") {
    return "bg-amber-500 text-slate-950";
  }
  return "bg-slate-200 text-slate-800";
}

function getSpeciesLabel(petType: string, breed: string | null): string {
  const map: Record<string, string> = {
    cat: "貓",
    dog: "狗",
    bird: "雀鳥",
    other: "其他",
  };
  const sp = map[petType.toLowerCase()] || petType || "";
  if (sp && breed) return `${sp} · ${breed}`;
  return breed || sp || "毛孩";
}

async function compressPhotoForMatch(file: File): Promise<File> {
  // Keep small files directly if already standard JPEG/PNG under 1.5MB
  if ((file.type === "image/jpeg" || file.type === "image/png") && file.size <= 1.5 * 1024 * 1024) {
    return file;
  }
  return new Promise<File>((resolve) => {
    const img = new Image();
    const objUrl = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const maxSide = 1024;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(objUrl);
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objUrl);
            if (!blob) {
              resolve(file);
              return;
            }
            resolve(new File([blob], "match-photo.jpg", { type: "image/jpeg" }));
          },
          "image/jpeg",
          0.86,
        );
      } catch {
        URL.revokeObjectURL(objUrl);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      resolve(file);
    };
    img.src = objUrl;
  });
}

export default function SosPhotoMatchClient() {
  const [direction, setDirection] = useState<MatchDirection>("found_to_lost");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [species, setSpecies] = useState<SpeciesChoice>("all");
  const [district, setDistrict] = useState<string>("");
  const [date, setDate] = useState<string>("");
  const [showFilters, setShowFilters] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [hasSearched, setHasSearched] = useState(false);
  const [matches, setMatches] = useState<MatchCandidate[]>([]);
  const [resultDirection, setResultDirection] = useState<MatchDirection>("found_to_lost");

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFilePicked = (file: File | null) => {
    setErrorMsg("");
    if (!file) return;
    const lowerName = file.name.toLowerCase();
    const validType =
      file.type === "image/jpeg" ||
      file.type === "image/png" ||
      lowerName.endsWith(".jpg") ||
      lowerName.endsWith(".jpeg") ||
      lowerName.endsWith(".png");
    if (!validType) {
      setErrorMsg("只支援上載 JPG 或 PNG 相片檔案，請重新選擇。");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg("相片檔案太大，請選擇 15MB 以下嘅相片。");
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setHasSearched(false);
  };

  const handleStartMatch = async () => {
    if (!selectedFile) {
      setErrorMsg("請先上載或拍攝一張毛孩相片。");
      return;
    }
    if (submitting) return;
    setSubmitting(true);
    setErrorMsg("");

    try {
      const preparedFile = await compressPhotoForMatch(selectedFile);
      const fd = new FormData();
      fd.append("photo", preparedFile);
      fd.append("direction", direction);
      fd.append("species", species);
      if (district) fd.append("district", district);
      if (date) fd.append("date", date);

      const res = await fetch("/api/sos/match", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        matches?: MatchCandidate[];
        direction?: MatchDirection;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "相片配對暫時未能完成，請稍後再試。");
      }

      setMatches(Array.isArray(json.matches) ? json.matches : []);
      setResultDirection(json.direction || direction);
      setHasSearched(true);

      window.setTimeout(() => {
        resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 100);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "相片配對失敗，請稍後再試。");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-orange-50/70 via-white to-slate-50 text-slate-900">
      <UnifiedSiteHeader activeNav="sos" />

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-16 pt-5 md:pt-8">
        <div className="mb-4 flex items-center justify-between gap-2">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 shadow-sm transition hover:bg-slate-50"
          >
            ← 返回尋寵地圖
          </Link>
        </div>

        {/* Hero Title */}
        <section className="rounded-3xl border border-orange-200/80 bg-white p-5 shadow-sm md:p-7">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-3 py-1 text-xs font-black text-orange-900">
            📷 尋寵相片疑似配對
          </div>
          <h1 className="mt-2.5 text-2xl font-black tracking-tight text-slate-900 md:text-3xl">
            上載一張相，縮窄疑似配對範圍
          </h1>
          <p className="mt-2 text-base leading-relaxed text-slate-600">
            免登入即可使用。系統會按相片特徵同平台未結案個案作比對，列出最相似嘅候選個案俾你逐宗核對。
          </p>

          {/* Step 1: Direction */}
          <div className="mt-6">
            <div className="mb-2.5 text-base font-black text-slate-900">1. 揀選你的情況</div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setDirection("found_to_lost")}
                className={[
                  "flex min-h-[76px] flex-col items-start justify-center rounded-2xl border-2 px-4 py-3.5 text-left transition",
                  direction === "found_to_lost"
                    ? "border-orange-500 bg-orange-50 text-orange-950 shadow-sm"
                    : "border-slate-200 bg-white text-slate-700 hover:border-slate-300",
                ].join(" ")}
              >
                <span className="text-base font-black">🐾 我拾獲／見到一隻毛孩</span>
                <span className="mt-1 text-xs font-semibold text-slate-600">
                  配對平台未結案嘅「走失」個案
                </span>
              </button>

              <button
                type="button"
                onClick={() => setDirection("lost_to_found")}
                className={[
                  "flex min-h-[76px] flex-col items-start justify-center rounded-2xl border-2 px-4 py-3.5 text-left transition",
                  direction === "lost_to_found"
                    ? "border-orange-500 bg-orange-50 text-orange-950 shadow-sm"
                    : "border-slate-200 bg-white text-slate-700 hover:border-slate-300",
                ].join(" ")}
              >
                <span className="text-base font-black">🔍 我走失咗毛孩</span>
                <span className="mt-1 text-xs font-semibold text-slate-600">
                  配對平台未結案嘅「拾獲／目擊」個案
                </span>
              </button>
            </div>
          </div>

          {/* Step 2: Upload Photo */}
          <div className="mt-6">
            <div className="mb-2.5 text-base font-black text-slate-900">2. 上載毛孩相片（JPG／PNG）</div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,.jpg,.jpeg,.png"
              onChange={(e) => handleFilePicked(e.target.files?.[0] || null)}
              className="hidden"
            />

            {previewUrl ? (
              <div className="space-y-3">
                <div className="relative flex h-64 w-full items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-900/5">
                  <img
                    src={previewUrl}
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-35 blur-xl"
                  />
                  <img
                    src={previewUrl}
                    alt="已選擇的毛孩相片預覽"
                    className="relative z-10 h-full w-full object-contain"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-50"
                  >
                    📷 更換相片
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (previewUrl) URL.revokeObjectURL(previewUrl);
                      setPreviewUrl("");
                      setSelectedFile(null);
                      setHasSearched(false);
                      setMatches([]);
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }}
                    className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-100 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-200"
                  >
                    移除
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[168px] w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-orange-300 bg-orange-50/50 px-4 py-6 text-center transition hover:bg-orange-50"
              >
                <span className="text-4xl" aria-hidden="true">
                  📸
                </span>
                <span className="text-base font-black text-orange-950">
                  撳呢度揀相或即場影相上載
                </span>
                <span className="text-xs font-semibold text-slate-600">
                  支援 JPG／PNG・相片只用作今次即時比對，唔會公開亦唔會長期保存
                </span>
              </button>
            )}
          </div>

          {/* Optional Narrowing Filters */}
          <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className="flex min-h-[44px] w-full items-center justify-between text-left text-sm font-black text-slate-800"
            >
              <span>🎯 選填篩選條件（物種、大概地區、日期 — 唔填都得）</span>
              <span className="text-xs font-bold text-orange-700">{showFilters ? "收起 ▲" : "展開 ▼"}</span>
            </button>

            {showFilters ? (
              <div className="mt-3 space-y-4 border-t border-slate-200 pt-3">
                <div>
                  <div className="mb-1.5 text-sm font-bold text-slate-700">物種（選填）</div>
                  <div className="flex flex-wrap gap-2">
                    {SPECIES_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setSpecies(opt.key)}
                        className={[
                          "min-h-[44px] rounded-full px-3.5 py-2 text-sm font-bold transition",
                          species === opt.key
                            ? "bg-slate-900 text-white"
                            : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100",
                        ].join(" ")}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-bold text-slate-700">
                      大概地區（選填）
                    </span>
                    <select
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base font-medium text-slate-900"
                    >
                      <option value="">全港（不限地區）</option>
                      {DISTRICTS_HK.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="mb-1.5 block text-sm font-bold text-slate-700">
                      {direction === "found_to_lost" ? "見到日期（選填）" : "走失日期（選填）"}
                    </span>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base font-medium text-slate-900"
                    />
                  </label>
                </div>
              </div>
            ) : null}
          </div>

          {errorMsg ? (
            <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-800">
              ⚠️ {errorMsg}
            </div>
          ) : null}

          {/* Submit CTA */}
          <div className="mt-5">
            <button
              type="button"
              disabled={submitting || !selectedFile}
              onClick={() => void handleStartMatch()}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-orange-600 px-5 py-3.5 text-base font-black text-white shadow-md transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
            >
              {submitting ? (
                <>
                  <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  <span>正在比對未結案個案相片特徵…</span>
                </>
              ) : (
                <span>🔎 開始配對</span>
              )}
            </button>
            {!selectedFile ? (
              <p className="mt-2 text-center text-sm font-bold text-orange-700">
                上載相片後就可以開始配對。
              </p>
            ) : null}
            <p className="mt-2 text-center text-xs font-medium text-slate-500">
              私隱保護：你上載嘅相片只用於今次即時特徵比對，完成後不會公開或留存。
            </p>
          </div>
        </section>

        {/* Results Section */}
        {hasSearched ? (
          <section ref={resultsRef} className="mt-6 space-y-4">
            {/* Fixed honest disclaimer banner */}
            <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3.5 text-sm font-bold leading-relaxed text-amber-950">
              ⚠️ {DISCLAIMER_TEXT}
            </div>

            {matches.length > 0 ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-black text-slate-900">
                    疑似配對候選個案（共 {matches.length} 宗）
                  </h2>
                  <span className="text-xs font-semibold text-slate-500">
                    {resultDirection === "found_to_lost"
                      ? "只列出未結案走失個案"
                      : "只列出未結案拾獲／目擊個案"}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {matches.map((item) => (
                    <Link
                      key={item.id}
                      href={`/sos/${encodeURIComponent(item.id)}`}
                      className="group flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-orange-300 hover:shadow-md"
                    >
                      <div className="relative h-52 w-full overflow-hidden bg-slate-100">
                        {item.image_url ? (
                          <>
                            <img
                              src={item.image_url}
                              alt=""
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-35 blur-xl"
                            />
                            <img
                              src={item.image_url}
                              alt={item.pet_name}
                              className="relative z-10 h-full w-full object-contain"
                            />
                          </>
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-sm font-bold text-slate-400">
                            暫無相片
                          </div>
                        )}
                        <span
                          className={[
                            "absolute right-3 top-3 z-20 rounded-full px-3 py-1 text-xs font-black shadow-sm",
                            getTierBadgeClass(item.tier),
                          ].join(" ")}
                        >
                          {item.similarity_label}
                        </span>
                      </div>

                      <div className="flex flex-1 flex-col p-4">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-lg font-black text-slate-900 group-hover:text-orange-700">
                            {item.pet_name}
                          </h3>
                          <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                            {getSpeciesLabel(item.pet_type, item.breed)}
                          </span>
                        </div>

                        <div className="mt-2 space-y-1 text-sm text-slate-600">
                          <div className="line-clamp-1">
                            📍 {item.district && !item.location.includes(item.district) ? `${item.district} · ` : ""}
                            {item.location}
                          </div>
                          <div>
                            🗓️ {item.case_type === "lost" ? "走失日期" : "發現日期"}：
                            {formatDisplayDate(item.lost_time)}
                          </div>
                        </div>

                        <div className="mt-auto pt-3 text-sm font-black text-orange-700">
                          查看個案詳情及聯絡／認領 →
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              </>
            ) : (
              <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm md:p-8">
                <div className="text-4xl" aria-hidden="true">
                  🐾
                </div>
                <p className="mt-3 text-base font-black leading-relaxed text-slate-900">
                  暫時未配對到相似個案。你可以照樣開一宗新個案，等主人搵到你。
                </p>
                <p className="mt-2 text-sm text-slate-600">
                  你亦可以嘗試上載另一張更清晰、光線充足嘅正面相片再配對。
                </p>
                <div className="mt-5 flex flex-col justify-center gap-3 sm:flex-row">
                  <Link
                    href="/?openReport=1"
                    className="inline-flex min-h-[48px] items-center justify-center rounded-2xl bg-orange-600 px-6 py-3 text-base font-black text-white shadow-sm transition hover:bg-orange-700"
                  >
                    ➕ 開一宗新個案
                  </Link>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex min-h-[48px] items-center justify-center rounded-2xl border border-slate-300 bg-white px-5 py-3 text-base font-bold text-slate-800 hover:bg-slate-50"
                  >
                    📷 換張相再試
                  </button>
                </div>
              </div>
            )}
          </section>
        ) : null}
      </main>

      <SiteFooter />
    </div>
  );
}
