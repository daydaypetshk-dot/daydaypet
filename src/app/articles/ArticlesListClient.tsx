"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import type { PetArticleRow } from "@/app/api/articles/route";
import { SiteFooter } from "@/components/SiteFooterNotice";

const ARTICLE_CATEGORIES = [
  "全部",
  "狗狗照顧",
  "貓咪照顧",
  "雀鳥護理",
  "飲食健康",
  "急救常識",
  "香港帶寵攻略",
  "養寵貼士",
];

export default function ArticlesListClient() {
  const [items, setItems] = useState<PetArticleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);
  const [category, setCategory] = useState("全部");
  const [query, setQuery] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/articles", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        if (json?.ok) {
          setMigrationPending(Boolean(json.migrationPending));
          setItems(Array.isArray(json.items) ? json.items : []);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((a) => {
      if (category !== "全部" && a.category !== category) return false;
      if (!q) return true;
      return `${a.title} ${a.summary || ""} ${a.category}`.toLowerCase().includes(q);
    });
  }, [items, category, query]);

  return (
    <div className="min-h-[100svh] bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2 text-base font-black text-slate-900">
            <span>🐾</span>
            <span>日日寵 · 寵物小知識專欄</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/?mode=life"
              className="rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-black text-slate-700 hover:bg-slate-200"
            >
              🗺️ 寵物指南地圖
            </Link>
            <Link
              href="/birds"
              className="rounded-xl bg-sky-50 px-3.5 py-2 text-xs font-black text-sky-800 ring-1 ring-sky-200 hover:bg-sky-100"
            >
              🦜 雀種圖鑑
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <section className="rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-sky-50/70 p-6 shadow-sm sm:p-8">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-black text-emerald-800">
            <span>📚</span>
            <span>日日寵編輯部 · 寵物小知識專欄</span>
          </div>
          <h1 className="mt-3 text-2xl font-black text-slate-900 sm:text-3xl">
            香港毛孩家長必讀：實用照顧、飲食與急救攻略
          </h1>
          <p className="mt-2 max-w-2xl text-xs font-semibold leading-relaxed text-slate-600 sm:text-sm">
            涵蓋貓狗日常護理、雀鳥照顧、飲食禁忌、走失預防與香港帶寵好去處，幫你輕鬆照顧屋企毛孩。
          </p>
        </section>

        {migrationPending ? (
          <div className="mt-5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs font-bold text-amber-900">
            專欄資料表尚未建立，請先執行 `supabase/migrations/057_pet_articles.sql`。
          </div>
        ) : null}

        <section className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {ARTICLE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={[
                  "rounded-full px-3.5 py-1.5 text-xs font-black transition",
                  category === cat
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100",
                ].join(" ")}
              >
                {cat}
              </button>
            ))}
          </div>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜尋文章關鍵字…"
            className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 shadow-sm outline-none focus:border-emerald-500 sm:w-64"
          />
        </section>

        {loading ? (
          <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-64 animate-pulse rounded-3xl bg-white ring-1 ring-slate-200" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="mt-6 rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-sm">
            <div className="text-4xl">📚🐾</div>
            <h2 className="mt-3 text-lg font-black text-slate-900">專欄文章陸續發佈中！</h2>
            <p className="mt-1.5 text-xs font-semibold text-slate-600">
              日日寵編輯部正準備緊一系列香港毛孩家長必讀攻略，敬請期待！
            </p>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {filtered.map((article) => (
              <Link
                key={article.id}
                href={`/articles/${encodeURIComponent(article.slug)}`}
                className="group flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md"
              >
                {article.cover_image_url ? (
                  <img
                    src={article.cover_image_url}
                    alt={article.title}
                    className="aspect-[16/9] w-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex aspect-[16/9] w-full items-center justify-center bg-gradient-to-br from-emerald-50 to-amber-50 text-4xl">
                    📚
                  </div>
                )}
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-emerald-800 ring-1 ring-emerald-200">
                      {article.category}
                    </span>
                    <span className="text-slate-400">{String(article.published_at || "").slice(0, 10)}</span>
                  </div>
                  <h2 className="mt-2.5 text-base font-black text-slate-900 group-hover:text-emerald-700">
                    {article.title}
                  </h2>
                  {article.summary ? (
                    <p className="mt-2 line-clamp-3 text-xs font-medium leading-relaxed text-slate-600">
                      {article.summary}
                    </p>
                  ) : null}
                  <div className="mt-auto pt-4 text-xs font-black text-emerald-700">閱讀全文 →</div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
