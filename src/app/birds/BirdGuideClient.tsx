"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { SiteFooter } from "@/components/SiteFooterNotice";
import { HK_PET_BIRDS, type BirdSpeciesInfo } from "@/lib/birds/species-data";

type CategoryFilter = "all" | BirdSpeciesInfo["category"];

const CATEGORY_TABS: { key: CategoryFilter; label: string }[] = [
  { key: "all", label: "🦜 全部雀種" },
  { key: "small_parrot", label: "🐤 小型鸚鵡" },
  { key: "medium_large_parrot", label: "🦜 中大型鸚鵡" },
  { key: "finch_other", label: "🐦 文鳥／鳴禽" },
];

export default function BirdGuideClient() {
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return HK_PET_BIRDS.filter((bird) => {
      if (category !== "all" && bird.category !== category) return false;
      if (!q) return true;
      const haystack = `${bird.zhName} ${bird.aka} ${bird.enName} ${bird.appearance}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [category, query]);

  return (
    <div className="min-h-[100svh] bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2 text-base font-black text-slate-900">
            <span>🐾</span>
            <span>日日寵 DayDayPet</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/?mode=sos"
              className="rounded-xl bg-red-50 px-3.5 py-2 text-xs font-black text-red-700 ring-1 ring-red-200 transition hover:bg-red-100"
            >
              🚨 SOS 尋寵地圖
            </Link>
            <Link
              href="/?mode=life"
              className="rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-black text-emerald-800 ring-1 ring-emerald-200 transition hover:bg-emerald-100"
            >
              🏥 搵珍禽異獸獸醫
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {/* Hero */}
        <section className="rounded-3xl border border-sky-200 bg-gradient-to-br from-sky-50 via-white to-emerald-50/70 p-6 shadow-sm sm:p-9">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1 text-xs font-black text-sky-800">
            <span>🦜</span>
            <span>雀友專區 · 香港常見寵物雀種圖鑑</span>
          </div>
          <h1 className="mt-3 text-2xl font-black tracking-tight text-slate-900 sm:text-4xl">
            執到雀仔唔知咩品種？一頁認清香港常見寵物鳥
          </h1>
          <p className="mt-3 max-w-3xl text-sm font-semibold leading-relaxed text-slate-600 sm:text-base">
            收錄香港最常見嘅 {HK_PET_BIRDS.length} 種家庭寵物鸚鵡及文鳥特徵、體型、飲食禁忌與拾獲應急處理，幫街坊第一時間辨認走失雀鳥並正確照顧。
          </p>
        </section>

        {/* Anti-impersonation leg-ring privacy warning */}
        <section className="mt-5 rounded-3xl border border-amber-300 bg-amber-50/90 p-5 shadow-sm">
          <div className="flex items-start gap-3">
            <span className="text-2xl">🛡️</span>
            <div className="space-y-1.5 text-xs font-semibold leading-relaxed text-amber-950 sm:text-sm">
              <div className="font-black text-amber-900">
                拾獲／走失雀鳥必讀：切勿公開完整腳環號碼！
              </div>
              <p>
                腳環號碼係雀仔最重要嘅身份證明，<strong>平台不會提供任何腳環查詢功能</strong>。如你執到戴有腳環嘅雀鳥，發帖尋主人時<strong>切勿公開完整腳環號碼或清晰近照</strong>，應要求自稱主人者講出正確腳環號碼及提供平日合照核實，防止不法之徒冒認！
              </p>
              <p className="text-amber-900/90">
                💡 拾獲應急：先將雀仔放喺暗靜透氣紙盒靜養保暖、提供少量室溫白開水，<strong>切勿強行餵食麵包、牛奶或不明食物</strong>；如見受傷或精神不振，請即到「寵物指南地圖 → 珍禽異獸診所」求醫。
              </p>
            </div>
          </div>
        </section>

        {/* Search & Filter */}
        <section className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-2">
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setCategory(tab.key)}
                className={[
                  "rounded-full px-4 py-2 text-xs font-black transition",
                  category === tab.key
                    ? "bg-slate-900 text-white shadow-sm"
                    : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100",
                ].join(" ")}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜尋雀種名、俗稱或羽色（例如：阿蘇、腮紅、紅尾）"
            className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 shadow-sm outline-none focus:border-sky-500 sm:w-80"
          />
        </section>

        {/* Species Cards */}
        <section className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
          {filtered.map((bird) => (
            <article
              key={bird.id}
              className="flex flex-col rounded-3xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-sky-300 hover:shadow-md"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-black text-slate-900">{bird.zhName}</h2>
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-black ${bird.colorBadge}`}>
                      {bird.aka}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs font-bold text-slate-400">{bird.enName}</div>
                </div>
                <div className="flex shrink-0 gap-1.5 text-[11px] font-bold text-slate-600">
                  <span className="rounded-xl bg-slate-100 px-2.5 py-1">📏 {bird.sizeCm}</span>
                  <span className="rounded-xl bg-slate-100 px-2.5 py-1">⏳ {bird.lifespan}</span>
                </div>
              </div>

              <div className="mt-4 space-y-2.5 text-xs leading-relaxed text-slate-700">
                <div className="rounded-2xl bg-slate-50 p-3">
                  <div className="font-black text-slate-900">👀 外觀辨認特徵</div>
                  <p className="mt-1 font-medium">{bird.appearance}</p>
                </div>
                <div className="rounded-2xl bg-sky-50/60 p-3">
                  <div className="font-black text-sky-900">💬 性格與叫聲（音量：{bird.noiseLevel}）</div>
                  <p className="mt-1 font-medium text-slate-700">{bird.personality}</p>
                </div>
                <div className="rounded-2xl bg-emerald-50/60 p-3">
                  <div className="font-black text-emerald-900">🥬 飲食與日常照顧</div>
                  <p className="mt-1 font-medium text-slate-700">{bird.dietTips}</p>
                </div>
                <div className="rounded-2xl bg-amber-50/70 p-3">
                  <div className="font-black text-amber-900">🆘 拾獲／走失處理貼士</div>
                  <p className="mt-1 font-medium text-slate-700">{bird.foundTips}</p>
                </div>
              </div>
            </article>
          ))}
        </section>

        {filtered.length === 0 ? (
          <div className="mt-8 rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm font-bold text-slate-500">
            搵唔到符合「{query}」嘅雀種，試下改用顏色或簡短關鍵字搜尋（例如：黃色、紅尾、玄鳳）。
          </div>
        ) : null}
      </main>

      <SiteFooter />
    </div>
  );
}
