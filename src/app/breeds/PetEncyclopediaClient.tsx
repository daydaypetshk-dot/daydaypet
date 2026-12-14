"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { SiteFooter } from "@/components/SiteFooterNotice";
import {
  ALL_PET_BREEDS,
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

  const activeCategoryMeta = useMemo(
    () =>
      selectedCategory === "all"
        ? null
        : PET_ENCYCLOPEDIA_CATEGORIES.find((c) => c.key === selectedCategory) ?? null,
    [selectedCategory],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ALL_PET_BREEDS.filter((item) => {
      if (selectedCategory !== "all" && item.category !== selectedCategory) return false;
      if (difficulty !== "all" && item.difficulty !== difficulty) return false;
      if (!q) return true;
      const hay = `${item.zhName} ${item.aka} ${item.enName} ${item.appearance} ${item.personality} ${item.careTips}`.toLowerCase();
      return hay.includes(q);
    });
  }, [selectedCategory, difficulty, query]);

  const countsByCategory = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of ALL_PET_BREEDS) {
      map[item.category] = (map[item.category] || 0) + 1;
    }
    return map;
  }, []);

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

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {/* Hero */}
        <section className="rounded-3xl border border-sky-200 bg-gradient-to-br from-sky-50 via-white to-amber-50/70 p-6 shadow-sm sm:p-9">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1 text-xs font-black text-sky-800">
            <span>📖</span>
            <span>香港常見寵物品種百科 · 7 大類 {ALL_PET_BREEDS.length} 種</span>
          </div>
          <h1 className="mt-3 text-2xl font-black tracking-tight text-slate-900 sm:text-4xl">
            {activeCategoryMeta
              ? `${activeCategoryMeta.icon} 香港常見${activeCategoryMeta.label}`
              : "香港常見寵物圖鑑（貓・狗・雀・兔・龜・倉鼠・蜥蜴）"}
          </h1>
          <p className="mt-3 max-w-3xl text-sm font-semibold leading-relaxed text-slate-600 sm:text-base">
            {activeCategoryMeta
              ? activeCategoryMeta.seoDesc
              : "一頁查清香港最常見家庭寵物嘅外觀特徵、性格習性、香港氣候飲食照顧重點及注意事項。無論係養寵前做功課，定幫走失毛孩辨認品種，都一查即明！"}
          </p>
        </section>

        {/* Category Tabs (Real SEO links + instant state switch) */}
        <section className="mt-6 flex flex-wrap gap-2">
          <Link
            href="/breeds"
            onClick={(e) => {
              e.preventDefault();
              setSelectedCategory("all");
              window.history.replaceState(null, "", "/breeds");
            }}
            className={[
              "rounded-full px-4 py-2 text-xs font-black transition",
              selectedCategory === "all"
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
                setSelectedCategory(cat.key);
                window.history.replaceState(null, "", `/breeds/${cat.key}`);
              }}
              className={[
                "rounded-full px-4 py-2 text-xs font-black transition",
                selectedCategory === cat.key
                  ? "bg-slate-900 text-white shadow-sm"
                  : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100",
              ].join(" ")}
            >
              {cat.icon} {cat.label.replace("圖鑑", "")}（{countsByCategory[cat.key] || 0}）
            </Link>
          ))}
        </section>

        {/* Category-specific Safety Banner */}
        {activeCategoryMeta?.safetyBanner ? (
          <section className="mt-5 rounded-3xl border border-amber-300 bg-amber-50/90 p-5 shadow-sm">
            <div className="text-sm font-black text-amber-950">{activeCategoryMeta.safetyBanner.title}</div>
            <p className="mt-1.5 text-xs font-semibold leading-relaxed text-amber-900 sm:text-sm">
              {activeCategoryMeta.safetyBanner.body}
            </p>
          </section>
        ) : null}

        {/* Search & Difficulty Filter */}
        <section className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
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
                {level === "all" ? "所有飼養難度" : level}
              </button>
            ))}
          </div>

          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜尋品種名、俗稱或特徵（如：唐貓、柴犬、垂耳兔、豹紋）"
            className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 shadow-sm outline-none focus:border-sky-500 sm:w-80"
          />
        </section>

        {/* Breed Cards */}
        <section className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
          {filtered.map((item) => {
            const catMeta = PET_ENCYCLOPEDIA_CATEGORIES.find((c) => c.key === item.category);
            return (
              <article
                key={item.id}
                className="flex flex-col rounded-3xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-sky-300 hover:shadow-md"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-black text-slate-900">
                        {catMeta?.icon} {item.zhName}
                      </h2>
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-black ${item.badgeColor}`}>
                        {item.aka}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs font-bold text-slate-400">{item.enName}</div>
                  </div>
                  <div className="flex flex-wrap justify-end gap-1.5 text-[11px] font-bold">
                    <span className="rounded-xl bg-slate-100 px-2.5 py-1 text-slate-700">📏 {item.size}</span>
                    <span className="rounded-xl bg-slate-100 px-2.5 py-1 text-slate-700">⏳ {item.lifespan}</span>
                    <span
                      className={[
                        "rounded-xl px-2.5 py-1 font-black",
                        item.difficulty === "新手友善"
                          ? "bg-emerald-50 text-emerald-800"
                          : item.difficulty === "中等"
                            ? "bg-amber-50 text-amber-900"
                            : "bg-rose-50 text-rose-800",
                      ].join(" ")}
                    >
                      {item.difficulty}
                    </span>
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
              </article>
            );
          })}
        </section>

        {filtered.length === 0 ? (
          <div className="mt-8 rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm font-bold text-slate-500">
            搵唔到符合「{query}」嘅品種，試下轉其他分類或簡短關鍵字搜尋。
          </div>
        ) : null}
      </main>

      <SiteFooter />
    </div>
  );
}
