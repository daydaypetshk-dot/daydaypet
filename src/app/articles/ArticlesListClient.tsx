"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import type { PetArticleRow } from "@/app/api/articles/route";
import { SiteFooter } from "@/components/SiteFooterNotice";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";

const ARTICLE_CATEGORIES = [
  "全部",
  "寵物食譜",
  "寵物急救",
  "日常護理",
  "行為訓練",
  "健康知識",
  "新手小貼士",
  "季節護理",
  "領養日",
  "毛孩冷知識",
  "寵物頻道推介",
];

export default function ArticlesListClient() {
  const [items, setItems] = useState<PetArticleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);
  const [category, setCategory] = useState("全部");
  const [query, setQuery] = useState("");
  const [brokenCoverIds, setBrokenCoverIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (typeof window === "undefined") return;
    const catParam = new URLSearchParams(window.location.search).get("category");
    if (catParam && ARTICLE_CATEGORIES.includes(catParam)) {
      setCategory(catParam);
    }
  }, []);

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
      <UnifiedSiteHeader activeNav="articles" />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <section className="rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-sky-50/70 p-6 shadow-sm sm:p-8">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-black text-emerald-800">
            <span>📚</span>
            <span>日日寵編輯部 · 寵物小知識專欄</span>
          </div>
          <h1 className="mt-3 text-2xl font-black text-slate-900 sm:text-3xl">
            寵物小知識專欄
          </h1>
          <p className="mt-2 max-w-2xl text-base font-medium leading-relaxed text-slate-700">
            收錄寵物食譜、寵物急救、日常護理、行為訓練、健康知識、季節護理、領養日資訊及寵物頻道推介，內容以實用參考為主，供毛孩家長查閱。
          </p>
        </section>

        {migrationPending ? (
          <div className="mt-5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm font-bold text-amber-900">
            專欄資料表尚未建立，請先執行 `supabase/migrations/057_pet_articles.sql`。
          </div>
        ) : null}

        <section className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-2">
            {ARTICLE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={[
                  "min-h-[44px] rounded-full px-4 py-2 text-sm font-black transition",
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
            className="min-h-[44px] w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-base font-medium text-slate-800 shadow-sm outline-none focus:border-emerald-500 sm:w-64"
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
            <h2 className="mt-3 text-lg font-black text-slate-900">專欄文章陸續整理發佈中</h2>
            <p className="mt-1.5 text-base font-medium text-slate-600">
              現時此分類暫未有文章，你可以切換其他分類或稍後再返嚟睇。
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
                {article.cover_image_url && !brokenCoverIds[article.id] ? (
                  <img
                    src={article.cover_image_url}
                    alt={article.title}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setBrokenCoverIds((prev) => ({ ...prev, [article.id]: true }))
                    }
                    className="aspect-[16/9] w-full bg-slate-100 object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex aspect-[16/9] w-full items-center justify-center bg-gradient-to-br from-emerald-50 to-amber-50 text-4xl">
                    📚
                  </div>
                )}
                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-center justify-between gap-2 text-xs font-bold">
                    <span className="rounded-full bg-emerald-50 px-3 py-1 text-emerald-800 ring-1 ring-emerald-200">
                      {article.category}
                    </span>
                    <span className="text-slate-500">{String(article.published_at || "").slice(0, 10)}</span>
                  </div>
                  <h2 className="mt-2.5 text-lg font-black text-slate-900 group-hover:text-emerald-700">
                    {article.title}
                  </h2>
                  {article.summary ? (
                    <p className="mt-2 line-clamp-3 text-base font-medium leading-relaxed text-slate-700">
                      {article.summary}
                    </p>
                  ) : null}
                  <div className="mt-auto pt-4 text-sm font-black text-emerald-700">閱讀全文 →</div>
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
