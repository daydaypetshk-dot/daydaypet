"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { SiteFooter } from "@/components/SiteFooterNotice";
import {
  ALL_PET_BREEDS,
  BREED_PHOTO_URLS,
  PET_ENCYCLOPEDIA_CATEGORIES,
  type PetBreedEntry,
  type PetEncyclopediaCategory,
} from "@/lib/breeds/encyclopedia-data";

type Props = {
  initialCategory?: PetEncyclopediaCategory | "all";
};

export default function PetEncyclopediaClient({ initialCategory = "all" }: Props) {
  const [selectedCategory, setSelectedCategory] = useState<PetEncyclopediaCategory | "all">(initialCategory);
  const [difficulty, setDifficulty] = useState<"all" | PetBreedEntry["difficulty"]>("all");
  const [query, setQuery] = useState("");
  const [showBackToTop, setShowBackToTop] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setShowBackToTop(window.scrollY > 420);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const trimmedQuery = query.trim();
  const isGlobalSearchActive = trimmedQuery.length > 0;
  const hasAnyFilter = isGlobalSearchActive || difficulty !== "all";

  const activeCategoryMeta = useMemo(
    () =>
      selectedCategory === "all"
        ? null
        : PET_ENCYCLOPEDIA_CATEGORIES.find((c) => c.key === selectedCategory) ?? null,
    [selectedCategory],
  );

  // P1 #2: When user types a search query, search across ALL 7 categories automatically
  const filtered = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    return ALL_PET_BREEDS.filter((item) => {
      if (!isGlobalSearchActive && selectedCategory !== "all" && item.category !== selectedCategory) {
        return false;
      }
      if (difficulty !== "all" && item.difficulty !== difficulty) return false;
      if (!q) return true;
      const catLabel = PET_ENCYCLOPEDIA_CATEGORIES.find((c) => c.key === item.category)?.label || "";
      const hay = `${item.zhName} ${item.aka} ${item.enName} ${catLabel} ${item.appearance} ${item.personality} ${item.careTips}`.toLowerCase();
      return hay.includes(q);
    });
  }, [selectedCategory, difficulty, trimmedQuery, isGlobalSearchActive]);

  const countsByCategory = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of ALL_PET_BREEDS) {
      map[item.category] = (map[item.category] || 0) + 1;
    }
    return map;
  }, []);

  // P1 #3: Switching category clears search query & difficulty filter so user never sees unexpected empty page
  const handleSelectCategory = (nextCat: PetEncyclopediaCategory | "all") => {
    setSelectedCategory(nextCat);
    setQuery("");
    setDifficulty("all");
    const targetPath = nextCat === "all" ? "/breeds" : `/breeds/${nextCat}`;
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", targetPath);
    }
  };

  const handleResetFilters = () => {
    setQuery("");
    setDifficulty("all");
  };

  return (
    <div className="min-h-[100svh] bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2 text-base font-black text-slate-900">
            <span>🐾</span>
            <span>日日寵 · 香港寵物圖鑑</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/?mode=sos"
              className="rounded-xl bg-red-50 px-3 py-2 text-xs font-black text-red-700 ring-1 ring-red-200 hover:bg-red-100"
            >
              🚨 SOS 尋寵
            </Link>
            <Link
              href="/?mode=life"
              className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-black text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100"
            >
              🏥 搵附近獸醫
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Hero */}
        <section className="rounded-3xl border border-sky-200 bg-gradient-to-br from-sky-50 via-white to-amber-50/70 p-6 shadow-sm sm:p-8">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1 text-xs font-black text-sky-800">
            <span>📖</span>
            <span>香港常見寵物品種百科 · 7 大類 {ALL_PET_BREEDS.length} 種</span>
          </div>
          <h1 className="mt-3 text-2xl font-black tracking-tight text-slate-900 sm:text-4xl">
            {activeCategoryMeta && !isGlobalSearchActive
              ? `${activeCategoryMeta.icon} 香港常見${activeCategoryMeta.label}`
              : "香港常見寵物圖鑑（貓・狗・雀・兔・龜・倉鼠・蜥蜴）"}
          </h1>
          <p className="mt-2.5 max-w-3xl text-sm font-semibold leading-relaxed text-slate-600 sm:text-base">
            {activeCategoryMeta && !isGlobalSearchActive
              ? activeCategoryMeta.seoDesc
              : "一頁查清香港最常見家庭寵物嘅實景外觀、性格習性、香港氣候飲食照顧重點及注意事項。無論係養寵前做功課，定幫走失毛孩辨認品種，都一查即明！"}
          </p>
        </section>

        {/* Sticky Filter & Search Bar (P2 #6 & #7) */}
        <section className="sticky top-[61px] z-20 -mx-4 mt-5 border-b border-slate-200/80 bg-slate-50/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
          {/* Category Tabs */}
          <div className="scrollbar-none flex flex-nowrap gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible">
            <Link
              href="/breeds"
              onClick={(e) => {
                e.preventDefault();
                handleSelectCategory("all");
              }}
              className={[
                "shrink-0 rounded-full px-3.5 py-1.5 text-xs font-black transition",
                selectedCategory === "all" && !isGlobalSearchActive
                  ? "bg-slate-900 text-white shadow-sm"
                  : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100",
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
                  "shrink-0 rounded-full px-3.5 py-1.5 text-xs font-black transition",
                  selectedCategory === cat.key && !isGlobalSearchActive
                    ? "bg-slate-900 text-white shadow-sm"
                    : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100",
                ].join(" ")}
              >
                {cat.icon} {cat.label.replace("圖鑑", "")}（{countsByCategory[cat.key] || 0}）
              </Link>
            ))}
          </div>

          {/* Search + Difficulty + Result Count Row */}
          <div className="mt-2.5 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["all", "新手友善", "中等", "進階"] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setDifficulty(level)}
                  className={[
                    "rounded-xl px-3 py-1.5 text-xs font-black transition",
                    difficulty === level
                      ? "bg-emerald-600 text-white shadow-sm"
                      : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100",
                  ].join(" ")}
                >
                  {level === "all" ? "所有難度" : level}
                </button>
              ))}
              <span className="ml-1 rounded-full bg-slate-200/80 px-2.5 py-1 text-[11px] font-black text-slate-700">
                {isGlobalSearchActive ? `🔍 全圖鑑共 ${filtered.length} 種` : `共 ${filtered.length} 種`}
              </span>
              {hasAnyFilter ? (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="rounded-xl bg-rose-50 px-2.5 py-1 text-[11px] font-black text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100"
                >
                  ✕ 清除篩選
                </button>
              ) : null}
            </div>

            <div className="relative w-full lg:w-[400px]">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜尋全圖鑑品種／俗稱（如：柴犬、唐貓、垂耳兔、豹紋）"
                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 shadow-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
          </div>
        </section>

        {/* Category-specific Safety Banner */}
        {activeCategoryMeta?.safetyBanner && !isGlobalSearchActive ? (
          <section className="mt-5 rounded-3xl border border-amber-300 bg-amber-50/90 p-5 shadow-sm">
            <div className="text-sm font-black text-amber-950">{activeCategoryMeta.safetyBanner.title}</div>
            <p className="mt-1.5 text-xs font-semibold leading-relaxed text-amber-900 sm:text-sm">
              {activeCategoryMeta.safetyBanner.body}
            </p>
          </section>
        ) : null}

        {/* Breed Cards with Real Photos */}
        {filtered.length > 0 ? (
          <section className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
            {filtered.map((item) => {
              const catMeta = PET_ENCYCLOPEDIA_CATEGORIES.find((c) => c.key === item.category);
              const photoUrl = item.imageUrl || BREED_PHOTO_URLS[item.id] || "";
              return (
                <article
                  key={item.id}
                  className="flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition hover:border-sky-300 hover:shadow-md"
                >
                  {photoUrl ? (
                    <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100">
                      <img
                        src={photoUrl}
                        alt={`${item.zhName}（${item.enName}）外觀實景相片`}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                      <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-black text-slate-800 shadow-sm backdrop-blur-sm">
                        {catMeta?.icon} {catMeta?.label.replace("圖鑑", "")}
                      </span>
                      <span
                        className={[
                          "absolute right-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-black shadow-sm",
                          item.difficulty === "新手友善"
                            ? "bg-emerald-600 text-white"
                            : item.difficulty === "中等"
                              ? "bg-amber-500 text-slate-950"
                              : "bg-rose-600 text-white",
                        ].join(" ")}
                      >
                        {item.difficulty}
                      </span>
                    </div>
                  ) : null}

                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-lg font-black text-slate-900">{item.zhName}</h2>
                          <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-black ${item.badgeColor}`}>
                            {item.aka}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs font-bold text-slate-400">{item.enName}</div>
                      </div>
                      <div className="flex flex-wrap justify-end gap-1.5 text-[11px] font-bold">
                        <span className="rounded-xl bg-slate-100 px-2.5 py-1 text-slate-700">📏 {item.size}</span>
                        <span className="rounded-xl bg-slate-100 px-2.5 py-1 text-slate-700">⏳ {item.lifespan}</span>
                      </div>
                    </div>

                    <div className="mt-4 space-y-2.5 text-xs leading-relaxed text-slate-700">
                      <div className="rounded-2xl bg-slate-50 p-3">
                        <div className="font-black text-slate-900">👀 外觀辨認特徵</div>
                        <p className="mt-1 font-medium">{item.appearance}</p>
                      </div>
                      <div className="rounded-2xl bg-sky-50/60 p-3">
                        <div className="font-black text-sky-900">💬 性格與習性</div>
                        <p className="mt-1 font-medium text-slate-700">{item.personality}</p>
                      </div>
                      <div className="rounded-2xl bg-emerald-50/60 p-3">
                        <div className="font-black text-emerald-900">🥗 香港飼養與飲食重點</div>
                        <p className="mt-1 font-medium text-slate-700">{item.careTips}</p>
                      </div>
                      <div className="rounded-2xl bg-amber-50/70 p-3">
                        <div className="font-black text-amber-900">⚠️ 注意事項／健康提示</div>
                        <p className="mt-1 font-medium text-slate-700">{item.caution}</p>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        ) : (
          <div className="mt-8 rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center shadow-sm">
            <div className="text-3xl">🔍🐾</div>
            <div className="mt-2 text-base font-black text-slate-900">
              {isGlobalSearchActive
                ? `全圖鑑中搵唔到符合「${trimmedQuery}」${difficulty !== "all" ? `（${difficulty}）` : ""}嘅品種`
                : `${activeCategoryMeta ? activeCategoryMeta.label : "圖鑑"}暫時未有「${difficulty}」難度嘅品種`}
            </div>
            <p className="mt-1 text-xs font-semibold text-slate-500">
              你可以按下方按鈕清除篩選條件，或轉用簡短關鍵字搜尋全圖鑑。
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={handleResetFilters}
                className="rounded-2xl bg-slate-900 px-5 py-2.5 text-xs font-black text-white shadow-sm hover:bg-slate-800"
              >
                🔄 清除篩選條件
              </button>
              {selectedCategory !== "all" ? (
                <button
                  type="button"
                  onClick={() => handleSelectCategory("all")}
                  className="rounded-2xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-black text-slate-700 hover:bg-slate-50"
                >
                  ✨ 睇全部 {ALL_PET_BREEDS.length} 種寵物
                </button>
              ) : null}
            </div>
          </div>
        )}
      </main>

      {/* Floating Back-to-Top Button (P2 #7) */}
      {showBackToTop ? (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          aria-label="返回頂部"
          className="fixed bottom-6 right-5 z-40 inline-flex items-center gap-1.5 rounded-full bg-slate-900/90 px-4 py-2.5 text-xs font-black text-white shadow-lg backdrop-blur transition hover:bg-slate-800"
        >
          <span>⬆️</span>
          <span>返回頂部</span>
        </button>
      ) : null}

      <SiteFooter />
    </div>
  );
}
