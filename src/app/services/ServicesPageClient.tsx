"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import {
  buildWhatsAppUrl,
  PET_SERVICE_CATEGORIES,
  PET_SERVICE_CATEGORY_MAP,
  type PetServiceCategory,
  type PetServiceItem,
} from "@/lib/services/constants";
import GuideSubmissionModal from "@/components/guide/GuideSubmissionModal";
import { SiteFooter } from "@/components/SiteFooterNotice";
import { useSiteLogo } from "@/lib/site-logo/client";

export default function ServicesPageClient() {
  const { effectiveLogoUrl } = useSiteLogo();
  const [items, setItems] = useState<PetServiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<"all" | PetServiceCategory>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [submitModalOpen, setSubmitModalOpen] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMsg(null);
    fetch("/api/services", { cache: "no-store" })
      .then(async (res) => {
        const json = (await res.json().catch(() => ({}))) as {
          items?: PetServiceItem[];
          migrationPending?: boolean;
          error?: string;
        };
        if (!res.ok) throw new Error(json.error || "載入寵物服務失敗");
        if (!active) return;
        setMigrationPending(Boolean(json.migrationPending));
        setItems(Array.isArray(json.items) ? json.items : []);
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : "載入寵物服務失敗");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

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
      {/* 統一頂部導覽列 */}
      <header className="sticky top-0 z-40 border-b border-gray-100 bg-white">
        {/* 桌面版 (>=1280px) */}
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
                className="whitespace-nowrap rounded-2xl bg-transparent px-3.5 py-2.5 text-center text-sm font-black text-slate-700 transition hover:bg-white/80"
              >
                🚨 SOS 尋寵地圖
              </Link>
              <Link
                href="/?mode=life"
                className="whitespace-nowrap rounded-2xl bg-transparent px-3.5 py-2.5 text-center text-sm font-black text-slate-700 transition hover:bg-white/80"
              >
                🐾 寵物指南地圖
              </Link>
              <span className="whitespace-nowrap rounded-2xl bg-sky-600 px-3.5 py-2.5 text-center text-sm font-black text-white shadow">
                🚗 保險・Call車・上門
              </span>
              <Link
                href="/adopt"
                className="whitespace-nowrap rounded-2xl bg-transparent px-3.5 py-2.5 text-center text-sm font-black text-slate-700 transition hover:bg-white/80"
              >
                ❤️ 寵物領養
              </Link>
              <Link
                href="/shop"
                className="whitespace-nowrap rounded-2xl bg-transparent px-3.5 py-2.5 text-center text-sm font-black text-slate-700 transition hover:bg-white/80"
              >
                🛍️ 寵物市集
              </Link>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSubmitModalOpen(true)}
              className="whitespace-nowrap rounded-2xl bg-slate-900 px-4 py-2.5 text-sm font-black text-white shadow-sm transition hover:bg-slate-800"
            >
              🏪 商戶入駐
            </button>
          </div>
        </div>

        {/* 手機及平板版 (<1280px) */}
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
              onClick={() => setSubmitModalOpen(true)}
              className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-black text-white shadow-sm sm:px-4 sm:py-2"
            >
              🏪 上架合作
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
              className="inline-flex items-center justify-center whitespace-nowrap rounded-full bg-slate-100 px-1.5 py-1.5 text-[11px] font-bold text-slate-700 shadow-sm ring-1 ring-slate-200 sm:text-xs"
            >
              <span className="sm:hidden">🐾 地圖</span>
              <span className="hidden sm:inline">🐾 寵物指南地圖</span>
            </Link>
            <span className="inline-flex items-center justify-center whitespace-nowrap rounded-full bg-sky-600 px-1.5 py-1.5 text-[11px] font-bold text-white shadow-sm sm:text-xs">
              <span className="sm:hidden">🚗 上門</span>
              <span className="hidden sm:inline">🚗 保險・Call車・上門</span>
            </span>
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

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
        {/* Hero */}
        <section className="rounded-3xl border border-sky-100 bg-gradient-to-br from-sky-50 via-white to-amber-50/60 p-6 shadow-sm sm:p-8">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1 text-xs font-extrabold text-sky-800">
                <span>🧭 非實體門市／全港預約專區</span>
              </div>
              <h1 className="mt-3 text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
                寵物保險・Call 車・上門服務
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-base">
                集中整理唔需要去門市、全港通用或上門預約嘅毛孩服務——包括
                <strong className="font-bold text-slate-800"> 寵物保險、寵物 Call 車及專車、上門保姆遛狗、上門美容訓練、寵物移民代辦</strong>
                ，一鍵 WhatsApp 或直達官網報價預約。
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
                {loading ? "—" : (categoryCounts.all ?? 0)}
              </span>
            </button>
            {PET_SERVICE_CATEGORIES.filter((cat) => (loading && cat.key !== "other") || (categoryCounts[cat.key] ?? 0) > 0 || selectedCategory === cat.key).map((cat) => {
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
          {errorMsg && (
            <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
              {errorMsg}
            </div>
          )}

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
                const waUrl = buildWhatsAppUrl(item.whatsapp, item.name);
                return (
                  <article
                    key={item.id}
                    className={[
                      "flex flex-col overflow-hidden rounded-3xl border bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md",
                      item.is_featured
                        ? "border-amber-300 ring-2 ring-amber-200/70"
                        : "border-slate-200/80",
                    ].join(" ")}
                  >
                    {item.image_url && (
                      <div className="relative h-44 w-full overflow-hidden bg-slate-100">
                        <img
                          src={item.image_url}
                          alt={item.name}
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                        {item.is_featured && (
                          <span className="absolute left-3 top-3 rounded-full bg-amber-500 px-2.5 py-1 text-[11px] font-black text-white shadow">
                            ⭐ 精選推薦
                          </span>
                        )}
                      </div>
                    )}

                    <div className="flex flex-1 flex-col p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-1 text-xs font-extrabold text-sky-700 ring-1 ring-sky-200/70">
                          <span>{cat.icon}</span>
                          <span>{cat.shortLabel}</span>
                        </span>
                        {!item.image_url && item.is_featured && (
                          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-black text-amber-800">
                            ⭐ 精選推薦
                          </span>
                        )}
                      </div>

                      <h3 className="mt-3 text-lg font-black text-slate-900">{item.name}</h3>
                      {item.tagline && (
                        <p className="mt-1 text-xs font-bold text-sky-700">{item.tagline}</p>
                      )}
                      {item.description && (
                        <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-600">
                          {item.description}
                        </p>
                      )}

                      {item.highlights && item.highlights.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {item.highlights.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700"
                            >
                              ✓ {tag}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
                        {item.service_areas && item.service_areas.length > 0 && (
                          <div className="flex items-start gap-1.5">
                            <span className="shrink-0">📍</span>
                            <span>服務範圍：{item.service_areas.join("・")}</span>
                          </div>
                        )}
                        {item.price_note && (
                          <div className="flex items-start gap-1.5 font-semibold text-emerald-700">
                            <span className="shrink-0">💰</span>
                            <span>{item.price_note}</span>
                          </div>
                        )}
                      </div>

                      {(() => {
                        const btnCount = [waUrl, item.website_url, item.phone].filter(Boolean).length;
                        const hasAllThree = btnCount === 3;
                        const singleBtn = btnCount === 1;
                        return (
                          <div className="mt-auto grid grid-cols-2 gap-2 pt-4">
                            {waUrl && (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noreferrer"
                                className={[
                                  "inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-2xl bg-emerald-600 px-3 py-2.5 text-xs font-black text-white shadow-sm transition hover:bg-emerald-700",
                                  singleBtn ? "col-span-2" : "",
                                ].join(" ")}
                              >
                                💬 WhatsApp 查詢
                              </a>
                            )}
                            {item.website_url && (
                              <a
                                href={item.website_url}
                                target="_blank"
                                rel="noreferrer"
                                className={[
                                  "inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-2xl bg-sky-600 px-3 py-2.5 text-xs font-black text-white shadow-sm transition hover:bg-sky-700",
                                  singleBtn ? "col-span-2" : "",
                                ].join(" ")}
                              >
                                🌐 官網詳情 ↗
                              </a>
                            )}
                            {item.phone && (
                              <a
                                href={`tel:${item.phone.replace(/[^\d+]/g, "")}`}
                                className={[
                                  "inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-2xl bg-slate-100 px-3 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-200",
                                  hasAllThree || singleBtn ? "col-span-2" : "",
                                ].join(" ")}
                              >
                                📞 {item.phone}
                              </a>
                            )}
                          </div>
                        );
                      })()}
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
