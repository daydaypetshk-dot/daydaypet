"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { SiteFooter } from "@/components/SiteFooterNotice";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";
import {
  ALL_PET_BREEDS,
  BREED_PHOTO_URLS,
  PET_ENCYCLOPEDIA_CATEGORIES,
  type PetEncyclopediaCategory,
} from "@/lib/breeds/encyclopedia-data";

type Props = {
  initialCategory?: PetEncyclopediaCategory | "all";
};

export default function PetEncyclopediaClient({ initialCategory = "all" }: Props) {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("q") || "";

  const [selectedCategory, setSelectedCategory] = useState<PetEncyclopediaCategory | "all">(initialCategory);
  const [query, setQuery] = useState(initialQuery);
  const [showBackToTop, setShowBackToTop] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 360);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const trimmedQuery = query.trim();
  const isGlobalSearchActive = trimmedQuery.length > 0;

  const activeCategoryMeta = useMemo(
    () =>
      selectedCategory === "all"
        ? null
        : PET_ENCYCLOPEDIA_CATEGORIES.find((c) => c.key === selectedCategory) ?? null,
    [selectedCategory],
  );

  // Item 8 & 9: Keep browser <title> and URL (?q=...) cleanly synchronized for sharing
  useEffect(() => {
    if (typeof window === "undefined") return;
    const basePath = isGlobalSearchActive || selectedCategory === "all" ? "/breeds" : `/breeds/${selectedCategory}`;
    const nextUrl = isGlobalSearchActive ? `${basePath}?q=${encodeURIComponent(trimmedQuery)}` : basePath;
    if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
      window.history.replaceState(null, "", nextUrl);
    }

    if (isGlobalSearchActive) {
      document.title = `搜尋「${trimmedQuery}」｜香港寵物圖鑑｜日日寵 DayDayPet`;
    } else if (activeCategoryMeta) {
      document.title = `${activeCategoryMeta.icon} ${activeCategoryMeta.seoTitle}｜日日寵 DayDayPet`;
    } else {
      document.title = "📖 香港常見寵物圖鑑（貓・狗・雀・兔・龜・倉鼠・蜥蜴）｜日日寵 DayDayPet";
    }
  }, [selectedCategory, trimmedQuery, isGlobalSearchActive, activeCategoryMeta]);

  const filtered = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    return ALL_PET_BREEDS.filter((item) => {
      if (!isGlobalSearchActive && selectedCategory !== "all" && item.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      const catLabel = PET_ENCYCLOPEDIA_CATEGORIES.find((c) => c.key === item.category)?.label || "";
      const hay = `${item.zhName} ${item.aka} ${item.enName} ${catLabel} ${item.appearance} ${item.personality} ${item.careTips}`.toLowerCase();
      return hay.includes(q);
    });
  }, [selectedCategory, trimmedQuery, isGlobalSearchActive]);

  // Categories relevant to show in the "🚫 絕對禁忌" box (even on All / Search views!)
  const relevantForbiddenMetas = useMemo(() => {
    if (activeCategoryMeta && !isGlobalSearchActive) return [activeCategoryMeta];
    if (isGlobalSearchActive) {
      const matchedCats = new Set(filtered.map((i) => i.category));
      return PET_ENCYCLOPEDIA_CATEGORIES.filter((c) => matchedCats.has(c.key));
    }
    return PET_ENCYCLOPEDIA_CATEGORIES;
  }, [activeCategoryMeta, isGlobalSearchActive, filtered]);

  const [allForbiddenExpanded, setAllForbiddenExpanded] = useState(false);

  const countsByCategory = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of ALL_PET_BREEDS) {
      map[item.category] = (map[item.category] || 0) + 1;
    }
    return map;
  }, []);

  // Item 8: Switching category clears search and scrolls smoothly back to top
  const handleSelectCategory = (nextCat: PetEncyclopediaCategory | "all") => {
    setSelectedCategory(nextCat);
    setQuery("");
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  return (
    <div className="min-h-[100svh] bg-slate-50 text-slate-900">
      <UnifiedSiteHeader />

      <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-6">
        {/* Compact High-Contrast Hero (Item 10) */}
        <section className="rounded-3xl border border-sky-200 bg-gradient-to-br from-sky-50 via-white to-amber-50/70 p-5 shadow-sm sm:p-6">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1 text-xs font-black text-sky-900">
            <span>📖</span>
            <span>香港常見寵物品種百科 · 7 大類 {ALL_PET_BREEDS.length} 種</span>
          </div>
          <h1 className="mt-2.5 text-2xl font-black tracking-tight text-slate-950 sm:text-3xl">
            {activeCategoryMeta && !isGlobalSearchActive
              ? `${activeCategoryMeta.icon} 香港常見${activeCategoryMeta.label}`
              : "香港常見寵物圖鑑（貓・狗・雀・兔・龜・倉鼠・蜥蜴）"}
          </h1>
          <p className="mt-2 max-w-3xl text-sm font-semibold leading-relaxed text-slate-700 sm:text-base">
            {activeCategoryMeta && !isGlobalSearchActive
              ? activeCategoryMeta.seoDesc
              : "提供客觀壽命、音量及空間需求，加上各類寵物絕對禁忌與香港氣候照顧重點，幫你養寵前做足功課，亦方便街坊辨認走失毛孩。"}
          </p>
        </section>

        {/* Compact Sticky Category & Global Search Bar (Item 10: slim on mobile) */}
        <section className="sticky top-[88px] z-20 -mx-4 mt-3 border-b border-slate-200 bg-slate-50/95 px-3 py-2 backdrop-blur sm:-mx-6 sm:px-6 xl:top-28">
          <div className="flex flex-col gap-1.5 lg:flex-row lg:items-center lg:justify-between lg:gap-2.5">
            <div className="scrollbar-none flex flex-nowrap items-center gap-1.5 overflow-x-auto sm:flex-wrap sm:overflow-visible">
              <Link
                href="/breeds"
                onClick={(e) => {
                  e.preventDefault();
                  handleSelectCategory("all");
                }}
                className={[
                  "shrink-0 rounded-full px-3 py-1 text-xs font-black transition sm:px-3.5 sm:py-1.5 sm:text-sm",
                  selectedCategory === "all" && !isGlobalSearchActive
                    ? "bg-slate-900 text-white shadow-sm"
                    : "bg-white text-slate-800 ring-1 ring-slate-300 hover:bg-slate-100",
                ].join(" ")}
              >
                ✨ 全部（{ALL_PET_BREEDS.length}）
              </Link>
              {PET_ENCYCLOPEDIA_CATEGORIES.map((cat) => (
                <Link
                  key={cat.key}
                  href={`/breeds/${cat.key}`}
                  onClick={(e) => {
                    e.preventDefault();
                    handleSelectCategory(cat.key);
                  }}
                  className={[
                    "shrink-0 rounded-full px-3 py-1 text-xs font-black transition sm:px-3.5 sm:py-1.5 sm:text-sm",
                    selectedCategory === cat.key && !isGlobalSearchActive
                      ? "bg-slate-900 text-white shadow-sm"
                      : "bg-white text-slate-800 ring-1 ring-slate-300 hover:bg-slate-100",
                  ].join(" ")}
                >
                  {cat.icon} {cat.label.replace("圖鑑", "")}（{countsByCategory[cat.key] || 0}）
                </Link>
              ))}
            </div>

            <div className="flex items-center gap-1.5 lg:w-[400px] lg:shrink-0">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜尋全圖鑑（如：邊牧、唐貓、垂耳兔）"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 placeholder:text-slate-500 shadow-sm outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-500/20 sm:rounded-2xl sm:px-4 sm:py-2 sm:text-sm"
              />
              <span className="shrink-0 rounded-full bg-slate-200 px-2.5 py-1 text-xs font-black text-slate-800">
                共 {filtered.length} 種
              </span>
              {isGlobalSearchActive ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="shrink-0 rounded-xl bg-rose-100 px-2.5 py-1 text-xs font-black text-rose-800 hover:bg-rose-200"
                >
                  清除
                </button>
              ) : null}
            </div>
          </div>
        </section>

        {/* Item 1: Show "🚫 絕對禁忌" on Category, Search Results, AND All views */}
        {relevantForbiddenMetas.length > 0 ? (
          <div className="mt-4 space-y-3">
            {selectedCategory === "all" && !isGlobalSearchActive ? (
              <section className="rounded-3xl border border-red-200 bg-red-50/85 p-4 shadow-sm sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-base font-black text-red-900">
                    🚫 7 大類寵物絕對禁忌速查（切勿餵食或接觸）
                  </div>
                  <button
                    type="button"
                    onClick={() => setAllForbiddenExpanded((v) => !v)}
                    className="rounded-xl bg-white px-3 py-1.5 text-xs font-black text-red-800 ring-1 ring-red-200 hover:bg-red-100"
                  >
                    {allForbiddenExpanded ? "收起詳細清單 ▲" : "展開全部 7 類禁忌 ▼"}
                  </button>
                </div>
                {allForbiddenExpanded ? (
                  <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                    {PET_ENCYCLOPEDIA_CATEGORIES.map((cat) => (
                      <div key={cat.key} className="rounded-2xl bg-white/90 p-3.5 ring-1 ring-red-100">
                        <div className="text-sm font-black text-red-900">
                          {cat.icon} {cat.forbiddenTitle.replace("🚫 ", "")}
                        </div>
                        <ul className="mt-1.5 space-y-1 text-xs font-semibold leading-relaxed text-slate-800 sm:text-sm">
                          {cat.forbiddenItems.map((fi, idx) => (
                            <li key={idx}>• {fi}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1.5 text-sm font-semibold leading-relaxed text-slate-800">
                    🐶 狗忌朱古力／提子／木糖醇／洋蔥蒜 · 🐱 貓忌百合花（致命）／洋蔥蒜／止痛藥 · 🦜 雀忌不黏鑊煙霧／牛油果／香薰 · 🐰 兔忌薯仔／乳製品 · 🐹 倉鼠忌合籠／水洗 · 🐢 龜忌放生 · 🦎 蜥蜴忌螢火蟲／鈣沙。
                  </p>
                )}
              </section>
            ) : (
              relevantForbiddenMetas.map((meta) => (
                <section key={meta.key} className="rounded-3xl border border-red-200 bg-red-50/85 p-5 shadow-sm">
                  <div className="text-base font-black text-red-900">
                    {meta.icon} {meta.forbiddenTitle}
                  </div>
                  <ul className="mt-2.5 grid grid-cols-1 gap-2 text-sm font-semibold leading-relaxed text-slate-800 sm:grid-cols-2">
                    {meta.forbiddenItems.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-0.5 text-red-600">•</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))
            )}

            {activeCategoryMeta?.safetyBanner && !isGlobalSearchActive ? (
              <section className="rounded-3xl border border-amber-300 bg-amber-50/90 p-5 shadow-sm">
                <div className="text-base font-black text-amber-950">{activeCategoryMeta.safetyBanner.title}</div>
                <p className="mt-1.5 text-sm font-semibold leading-relaxed text-amber-950/90">
                  {activeCategoryMeta.safetyBanner.body}
                </p>
              </section>
            ) : null}
          </div>
        ) : null}

        {/* Breed Cards */}
        {filtered.length > 0 ? (
          <section className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
            {filtered.map((item) => {
              const catMeta = PET_ENCYCLOPEDIA_CATEGORIES.find((c) => c.key === item.category);
              const photoUrl = item.imageUrl || BREED_PHOTO_URLS[item.id] || "";
              return (
                <article
                  key={item.id}
                  className="flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition hover:border-sky-300 hover:shadow-md"
                >
                  {photoUrl ? (
                    <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#FFF8EE]">
                      <img
                        src={photoUrl}
                        alt={`${item.zhName}（${item.enName}）圖鑑插畫`}
                        className="h-full w-full object-contain"
                        loading="lazy"
                      />
                      <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-black text-slate-900 shadow-sm ring-1 ring-slate-200/80">
                        {catMeta?.icon} {catMeta?.label.replace("圖鑑", "")}
                      </span>
                      <span className="absolute bottom-2 right-2.5 rounded-full bg-white/85 px-2 py-0.5 text-[10px] font-bold text-slate-600 backdrop-blur-sm">
                        🎨 AI 繪製示意圖
                      </span>
                    </div>
                  ) : null}

                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-xl font-black text-slate-950">{item.zhName}</h2>
                          <span className={`rounded-full px-3 py-0.5 text-xs font-black ${item.badgeColor}`}>
                            {item.aka}
                          </span>
                        </div>
                        <div className="mt-1 text-sm font-bold text-slate-600">{item.enName}</div>
                      </div>
                      <span className="rounded-xl bg-slate-100 px-3 py-1 text-xs font-bold text-slate-800">
                        📏 {item.size}
                      </span>
                    </div>

                    {/* Objective 3-Metric Facts Grid (壽命、音量、空間需求) */}
                    <div className="mt-3.5 grid grid-cols-3 gap-2 text-sm font-bold text-slate-800">
                      <div className="rounded-xl bg-slate-100/90 px-3 py-2">
                        <div className="text-xs font-bold text-slate-500">⏳ 壽命</div>
                        <div className="mt-0.5 text-slate-950">{item.lifespan}</div>
                      </div>
                      <div className="rounded-xl bg-slate-100/90 px-3 py-2">
                        <div className="text-xs font-bold text-slate-500">🔊 音量</div>
                        <div className="mt-0.5 text-slate-950">{item.noiseLevel}</div>
                      </div>
                      <div className="rounded-xl bg-slate-100/90 px-3 py-2">
                        <div className="text-xs font-bold text-slate-500">🏠 空間需求</div>
                        <div className="mt-0.5 text-slate-950">{item.spaceNeed}</div>
                      </div>
                    </div>

                    <div className="mt-4 space-y-2.5 text-sm leading-relaxed text-slate-800 sm:text-[15px]">
                      <div className="rounded-2xl bg-slate-50 p-3.5">
                        <div className="font-black text-slate-950">👀 外觀辨認特徵</div>
                        <p className="mt-1 font-medium">{item.appearance}</p>
                      </div>
                      <div className="rounded-2xl bg-sky-50/70 p-3.5">
                        <div className="font-black text-sky-950">💬 性格與習性</div>
                        <p className="mt-1 font-medium text-slate-800">{item.personality}</p>
                      </div>
                      <div className="rounded-2xl bg-emerald-50/70 p-3.5">
                        <div className="font-black text-emerald-950">🥗 香港飼養與飲食重點</div>
                        <p className="mt-1 font-medium text-slate-800">{item.careTips}</p>
                      </div>
                      <div className="rounded-2xl bg-amber-50/80 p-3.5">
                        <div className="font-black text-amber-950">⚠️ 健康與照顧留意</div>
                        <p className="mt-1 font-medium text-slate-800">{item.caution}</p>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        ) : (
          <div className="mt-6 rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center shadow-sm">
            <div className="text-3xl">🔍🐾</div>
            <div className="mt-2 text-base font-black text-slate-900">
              全圖鑑中搵唔到符合「{trimmedQuery}」嘅品種
            </div>
            <p className="mt-1 text-xs font-semibold text-slate-600">
              試下改用簡短關鍵字（例如：柴犬、唐貓、垂耳兔、豹紋），或者清除搜尋瀏覽全部 {ALL_PET_BREEDS.length} 種。
            </p>
            <button
              type="button"
              onClick={() => setQuery("")}
              className="mt-4 rounded-2xl bg-slate-900 px-5 py-2.5 text-xs font-black text-white shadow-sm hover:bg-slate-800"
            >
              🔄 清除搜尋條件
            </button>
          </div>
        )}

        {/* Item 6: Medical Disclaimer */}
        <section className="mt-8 rounded-3xl border border-slate-200 bg-white p-5 text-sm leading-relaxed text-slate-700 shadow-sm">
          <div className="text-base font-black text-slate-900">🩺 醫療與飼養資訊免責聲明</div>
          <p className="mt-1.5 font-medium">
            本圖鑑所載之品種壽命、飲食建議、絕對禁忌、健康風險及應急處理僅供一般參考，並不構成專業獸醫診斷、處方或醫療建議。每隻寵物體質、年齡及病史均有差異；如毛孩出現食慾不振、嘔吐腹瀉、呼吸異常、外傷或疑似誤食禁忌物品，請立即帶往香港註冊獸醫診所或 24 小時動物醫院求診。
          </p>
        </section>
      </main>

      {showBackToTop ? (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          aria-label="返回頂部"
          className="fixed bottom-6 right-5 z-40 inline-flex items-center gap-1.5 rounded-full bg-slate-900/95 px-4 py-2.5 text-xs font-black text-white shadow-lg backdrop-blur transition hover:bg-slate-800"
        >
          <span>⬆️</span>
          <span>返回頂部</span>
        </button>
      ) : null}

      <SiteFooter />
    </div>
  );
}
