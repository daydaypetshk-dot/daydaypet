"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import {
  PET_SERVICE_CATEGORIES,
  PET_SERVICE_CATEGORY_MAP,
  type PetServiceCategory,
  type PetServiceItem,
} from "@/lib/services/constants";
import GuideSubmissionModal from "@/components/guide/GuideSubmissionModal";
import { SiteFooter } from "@/components/SiteFooterNotice";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";

const BANNER_PALETTES = [
  { gradient: "from-sky-600 via-blue-600 to-indigo-700", accent: "text-sky-700 bg-sky-50 border-sky-200" },
  { gradient: "from-emerald-600 via-teal-600 to-cyan-700", accent: "text-emerald-700 bg-emerald-50 border-emerald-200" },
  { gradient: "from-violet-600 via-purple-600 to-indigo-700", accent: "text-violet-700 bg-violet-50 border-violet-200" },
  { gradient: "from-amber-500 via-orange-500 to-rose-600", accent: "text-amber-800 bg-amber-50 border-amber-200" },
  { gradient: "from-rose-600 via-pink-600 to-fuchsia-700", accent: "text-rose-700 bg-rose-50 border-rose-200" },
  { gradient: "from-teal-600 via-emerald-600 to-green-700", accent: "text-teal-700 bg-teal-50 border-teal-200" },
  { gradient: "from-indigo-600 via-blue-700 to-slate-800", accent: "text-indigo-700 bg-indigo-50 border-indigo-200" },
  { gradient: "from-cyan-600 via-sky-600 to-blue-700", accent: "text-cyan-700 bg-cyan-50 border-cyan-200" },
  { gradient: "from-fuchsia-600 via-purple-600 to-violet-700", accent: "text-fuchsia-700 bg-fuchsia-50 border-fuchsia-200" },
  { gradient: "from-orange-600 via-red-500 to-rose-600", accent: "text-orange-700 bg-orange-50 border-orange-200" },
] as const;

function pickBannerPalette(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return BANNER_PALETTES[hash % BANNER_PALETTES.length];
}

function splitServiceDisplayTitle(rawName: string): { eyebrow: string | null; mainTitle: string } {
  const clean = String(rawName || "").trim();
  const sepMatch = clean.match(/^(.+?)\s*(?:—|－|｜|\|)\s*(.+)$/);
  if (sepMatch && sepMatch[1].trim().length >= 2 && sepMatch[2].trim().length >= 2) {
    return { eyebrow: sepMatch[1].trim(), mainTitle: sepMatch[2].trim() };
  }
  return { eyebrow: null, mainTitle: clean };
}

function ServiceBannerMotif({ category }: { category: PetServiceCategory }) {
  if (category === "insurance") {
    return (
      <svg
        viewBox="0 0 120 120"
        fill="none"
        aria-hidden="true"
        className="pointer-events-none absolute -right-3 -bottom-3 h-28 w-28 text-white/15"
      >
        <path
          d="M60 10L100 26V58C100 84 82 103 60 112C38 103 20 84 20 58V26L60 10Z"
          fill="currentColor"
        />
        <circle cx="48" cy="52" r="5" fill="white" fillOpacity="0.4" />
        <circle cx="60" cy="45" r="5.5" fill="white" fillOpacity="0.4" />
        <circle cx="72" cy="52" r="5" fill="white" fillOpacity="0.4" />
        <path
          d="M47 70C47 63 53 59 60 59C67 59 73 63 73 70C73 75 68 78 60 78C52 78 47 75 47 70Z"
          fill="white"
          fillOpacity="0.4"
        />
      </svg>
    );
  }
  if (category === "courses") {
    return (
      <svg
        viewBox="0 0 120 120"
        fill="none"
        aria-hidden="true"
        className="pointer-events-none absolute -right-3 -bottom-3 h-28 w-28 text-white/15"
      >
        <path d="M60 20L110 44L60 68L10 44L60 20Z" fill="currentColor" />
        <path
          d="M28 56V82C28 90 42 98 60 98C78 98 92 90 92 82V56L60 72L28 56Z"
          fill="currentColor"
        />
        <rect x="98" y="48" width="6" height="36" rx="3" fill="currentColor" />
      </svg>
    );
  }
  if (category === "transport") {
    return (
      <svg
        viewBox="0 0 120 120"
        fill="none"
        aria-hidden="true"
        className="pointer-events-none absolute -right-2 -bottom-3 h-28 w-28 text-white/15"
      >
        <path
          d="M24 64L34 40C36 35 41 32 47 32H73C79 32 84 35 86 40L96 64V88C96 92 93 95 89 95H84C80 95 77 92 77 88V84H43V88C43 92 40 95 36 95H31C27 95 24 92 24 88V64Z"
          fill="currentColor"
        />
        <circle cx="38" cy="72" r="6" fill="white" fillOpacity="0.45" />
        <circle cx="82" cy="72" r="6" fill="white" fillOpacity="0.45" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      aria-hidden="true"
      className="pointer-events-none absolute -right-3 -bottom-3 h-28 w-28 text-white/15"
    >
      <circle cx="38" cy="46" r="11" fill="currentColor" />
      <circle cx="60" cy="34" r="12" fill="currentColor" />
      <circle cx="82" cy="46" r="11" fill="currentColor" />
      <path
        d="M32 76C32 62 45 54 60 54C75 54 88 62 88 76C88 88 78 96 60 96C42 96 32 88 32 76Z"
        fill="currentColor"
      />
    </svg>
  );
}

export default function ServicesPageClient() {
  const [items, setItems] = useState<PetServiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);
  const [loadUnavailable, setLoadUnavailable] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [selectedCategory, setSelectedCategory] = useState<"all" | PetServiceCategory>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [submitModalOpen, setSubmitModalOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const maxAttempts = 3;

    const loadServices = async () => {
      setLoading(true);
      setLoadUnavailable(false);
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
          const res = await fetch("/api/services", { cache: "no-store" });
          const json = (await res.json().catch(() => ({}))) as {
            items?: PetServiceItem[];
            migrationPending?: boolean;
          };
          if (!res.ok) throw new Error("service_unavailable");
          if (!active) return;
          setMigrationPending(Boolean(json.migrationPending));
          setItems(Array.isArray(json.items) ? json.items : []);
          setLoading(false);
          return;
        } catch {
          if (!active) return;
          if (attempt < maxAttempts) {
            await new Promise((r) => window.setTimeout(r, 1200));
            continue;
          }
          setLoadUnavailable(true);
          setLoading(false);
        }
      }
    };

    void loadServices();
    return () => {
      active = false;
    };
  }, [reloadNonce]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: items.length };
    for (const item of items) {
      counts[item.category] = (counts[item.category] || 0) + 1;
    }
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedCategory !== "all" && item.category !== selectedCategory) return false;
      if (!q) return true;
      const hay = [
        item.name,
        item.tagline,
        item.description,
        item.price_note,
        ...(item.service_areas || []),
        ...(item.highlights || []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [items, selectedCategory, searchQuery]);

  const activeCategoryMeta =
    selectedCategory === "all" ? null : PET_SERVICE_CATEGORY_MAP[selectedCategory];

  return (
    <div className="min-h-screen bg-[#faf8f5] text-slate-900">
      <UnifiedSiteHeader activeNav="services" />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
        {/* Hero */}
        <section className="rounded-3xl border border-sky-100 bg-gradient-to-br from-sky-50 via-white to-amber-50/60 p-6 shadow-sm sm:p-8">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1 text-xs font-extrabold text-sky-800">
                <span>🧭 非實體門市／全港預約專區</span>
              </div>
              <h1 className="mt-3 text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
                <span className="sm:hidden">服務/網店</span>
                <span className="hidden sm:inline">保險/Call車/上門/網店</span>
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-base">
                集中整理唔需要去門市、全港通用或上門預約嘅毛孩服務——包括
                <strong className="font-bold text-slate-800"> 寵物保險、寵物 Call 車及專車、上門保姆遛狗、上門美容訓練、寵物移民代辦、寵物相關課程及寵物傳心</strong>
                ，入詳情頁即可睇齊聯絡方法、報價同街坊評論。
              </p>
            </div>

            <div className="w-full lg:w-80">
              <div className="relative">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜尋保險、Call 車、上門餵貓、移民..."
                  className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 pr-10 text-sm text-slate-800 shadow-sm outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                    aria-label="清除搜尋"
                  >
                    ✕
                  </button>
                ) : (
                  <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                    🔍
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* 分類篩選列 */}
          <div className="mt-6 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedCategory("all")}
              className={[
                "inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold transition sm:text-sm",
                selectedCategory === "all"
                  ? "bg-slate-900 text-white shadow-sm"
                  : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50",
              ].join(" ")}
            >
              <span>全部服務</span>
              <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[11px]">
                {loading || loadUnavailable ? "—" : (categoryCounts.all ?? 0)}
              </span>
            </button>
            {PET_SERVICE_CATEGORIES.filter((cat) => (loading && cat.key !== "other") || cat.key === "online-shop" || (categoryCounts[cat.key] ?? 0) > 0 || selectedCategory === cat.key).map((cat) => {
              const active = selectedCategory === cat.key;
              const count = categoryCounts[cat.key] ?? 0;
              return (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => setSelectedCategory(cat.key)}
                  className={[
                    "inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold transition sm:text-sm",
                    active
                      ? "bg-sky-600 text-white shadow-sm"
                      : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-sky-50/70",
                  ].join(" ")}
                >
                  <span>{cat.icon}</span>
                  <span>{cat.shortLabel}</span>
                  <span
                    className={[
                      "rounded-full px-1.5 py-0.5 text-[11px]",
                      active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500",
                    ].join(" ")}
                  >
                    {loading ? "—" : count}
                  </span>
                </button>
              );
            })}
          </div>

          {activeCategoryMeta && (
            <p className="mt-3 text-xs font-medium text-slate-600 sm:text-sm">
              {activeCategoryMeta.icon} <strong className="text-slate-800">{activeCategoryMeta.label}</strong>：
              {activeCategoryMeta.description}
            </p>
          )}
        </section>

        {/* 內容列表 */}
        <section className="mt-6">
          {migrationPending && (
            <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              管理員提示：請先喺 Supabase SQL Editor 執行 <code className="font-bold">053_pet_services_directory.sql</code> 建立 <code className="font-bold">pet_services</code> 資料表，之後即可喺後台新增及管理寵物服務。
            </div>
          )}

          {loading ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="h-64 animate-pulse rounded-3xl border border-slate-200/80 bg-white p-5"
                >
                  <div className="h-5 w-24 rounded-full bg-slate-200" />
                  <div className="mt-4 h-6 w-2/3 rounded bg-slate-200" />
                  <div className="mt-2 h-4 w-full rounded bg-slate-100" />
                  <div className="mt-2 h-4 w-4/5 rounded bg-slate-100" />
                </div>
              ))}
            </div>
          ) : loadUnavailable ? (
            <div className="rounded-3xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm">
              <div className="text-3xl" aria-hidden="true">🧭</div>
              <h2 className="mt-3 text-base font-black text-slate-800">
                服務名單正在更新中，請稍候再試
              </h2>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
                網絡連線暫時較慢，按下按鈕即可重新整理最新服務清單。
              </p>
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-2xl bg-slate-900 px-5 py-2.5 text-sm font-black text-white shadow-sm transition hover:bg-slate-800"
              >
                🔄 重新載入
              </button>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
              <div className="text-4xl">{activeCategoryMeta?.icon ?? "🧭"}</div>
              <h2 className="mt-3 text-lg font-black text-slate-800">
                {searchQuery.trim()
                  ? `暫時搵唔到符合「${searchQuery.trim()}」嘅服務`
                  : `「${activeCategoryMeta?.label ?? "寵物服務"}」正積極整理合作名單中`}
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
                如果你係香港寵物保險代理、Pet Taxi 專車、上門保姆、上門美容／訓練或寵物移民顧問，歡迎聯絡我哋免費或精選上架！
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                {searchQuery.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setSelectedCategory("all");
                    }}
                    className="rounded-full bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200"
                  >
                    顯示全部服務
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSubmitModalOpen(true)}
                  className="rounded-full bg-sky-600 px-5 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-sky-700"
                >
                  🏪 申請成為合作服務商
                </button>
              </div>
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {filteredItems.map((item) => {
                const cat = PET_SERVICE_CATEGORY_MAP[item.category] ?? PET_SERVICE_CATEGORY_MAP.other;
                const palette = pickBannerPalette(`${item.id}:${item.name}`);
                const { eyebrow, mainTitle } = splitServiceDisplayTitle(item.name);
                const visibleHighlights = (item.highlights || [])
                  .map((h) => String(h || "").trim())
                  .filter(
                    (h) =>
                      h &&
                      h !== "寵物相關課程" &&
                      h !== "寵物課程" &&
                      h !== "寵物傳心" &&
                      h !== "網上寵物店",
                  )
                  .slice(0, 3);

                return (
                  <article
                    key={item.id}
                    className={[
                      "group flex flex-col overflow-hidden rounded-3xl border bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg",
                      item.is_featured
                        ? "border-amber-300 ring-2 ring-amber-200/70"
                        : "border-slate-200/90",
                    ].join(" ")}
                  >
                    {/* 彩色頂部橫額（自家圖案，唔用第三方公司 logo） */}
                    <Link
                      href={`/services/${encodeURIComponent(item.id)}`}
                      className={[
                        "relative block overflow-hidden bg-gradient-to-br px-5 py-5 text-white",
                        palette.gradient,
                      ].join(" ")}
                    >
                      <ServiceBannerMotif category={item.category} />

                      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 text-xs font-black text-white backdrop-blur-sm">
                          <span>{cat.icon}</span>
                          <span>{cat.shortLabel}</span>
                        </span>
                        {item.is_featured && (
                          <span className="rounded-full bg-amber-400 px-2.5 py-1 text-[11px] font-black text-slate-950 shadow-sm">
                            ⭐ 精選
                          </span>
                        )}
                      </div>

                      <div className="relative z-10 mt-3.5">
                        {eyebrow ? (
                          <div className="text-xs font-extrabold tracking-wide text-white/85">
                            {eyebrow}
                          </div>
                        ) : null}
                        <h2 className="mt-0.5 text-xl font-black leading-snug text-white drop-shadow-sm">
                          {mainTitle}
                        </h2>
                        {item.tagline ? (
                          <p className="mt-1.5 line-clamp-2 text-xs font-semibold leading-relaxed text-white/90">
                            {item.tagline}
                          </p>
                        ) : null}
                      </div>
                    </Link>

                    {/* 卡片主體：2-3 項重點資料 + 地區 + 入詳情頁按鈕 */}
                    <div className="flex flex-1 flex-col p-5">
                      {visibleHighlights.length > 0 ? (
                        <ul className="space-y-2 text-sm font-semibold text-slate-700">
                          {visibleHighlights.map((hl, idx) => (
                            <li key={idx} className="flex items-start gap-2 leading-snug">
                              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-xs font-black text-emerald-700">
                                ✓
                              </span>
                              <span>{hl}</span>
                            </li>
                          ))}
                        </ul>
                      ) : null}

                      <div
                        className={[
                          "space-y-1.5 text-sm font-semibold text-slate-600",
                          visibleHighlights.length > 0 ? "mt-3.5 border-t border-slate-100 pt-3" : "",
                        ].join(" ")}
                      >
                        {item.price_note ? (
                          <div className="flex items-start gap-1.5 text-slate-800">
                            <span className="shrink-0">💰</span>
                            <span className="font-bold">{item.price_note}</span>
                          </div>
                        ) : null}
                        {item.service_areas && item.service_areas.length > 0 ? (
                          <div className="flex items-start gap-1.5">
                            <span className="shrink-0">📍</span>
                            <span>{item.service_areas.join("・")}</span>
                          </div>
                        ) : null}
                      </div>

                      <div className="mt-auto pt-4">
                        <Link
                          href={`/services/${encodeURIComponent(item.id)}`}
                          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-2xl bg-slate-900 px-4 py-2.5 text-sm font-black text-white shadow-sm transition hover:bg-sky-700"
                        >
                          {item.category === "courses"
                            ? "🎓 查看課程詳情與聯絡 →"
                            : item.category === "insurance"
                              ? "📄 查看保障詳情與聯絡 →"
                              : "📄 查看詳情、聯絡及評論 →"}
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* 底部說明卡 */}
        <section className="mt-10 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm sm:flex sm:items-center sm:justify-between sm:gap-6">
          <div>
            <h2 className="text-base font-black text-slate-900">想搵實體門市（獸醫、公園、美容店、餐廳、影樓）？</h2>
            <p className="mt-1 text-sm text-slate-600">
              實體地址同地圖定位都集中喺「🐾 寵物指南地圖」，可以按 18 區同設施標籤即時搵到最近地點。
            </p>
          </div>
          <Link
            href="/?mode=life"
            className="mt-4 inline-flex shrink-0 items-center justify-center rounded-2xl bg-emerald-600 px-5 py-2.5 text-sm font-black text-white shadow-sm transition hover:bg-emerald-700 sm:mt-0"
          >
            🐾 返回寵物指南地圖
          </Link>
        </section>
      </main>
      <GuideSubmissionModal
        open={submitModalOpen}
        onClose={() => setSubmitModalOpen(false)}
        initialMode="merchant_new_place"
        defaultCategoryValue={selectedCategory === "all" ? "service:insurance" : `service:${selectedCategory}`}
      />
      <SiteFooter />
    </div>
  );
}
