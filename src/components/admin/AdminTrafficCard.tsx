"use client";

import { useEffect, useState } from "react";

const VERCEL_ANALYTICS_URL =
  process.env.NEXT_PUBLIC_VERCEL_ANALYTICS_URL ||
  "https://vercel.com/sheungs-projects/trae_daydaypet202605_9um9/analytics";

type MatchUsageSummary = {
  today: number;
  last7Days: number;
  total: number;
  indexedPets: number;
  missingPets: number;
};

function getHkDateKey(offsetDays = 0): string {
  const d = new Date(Date.now() - offsetDays * 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const pick = (t: string) => parts.find((p) => p.type === t)?.value || "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

export default function AdminTrafficCard() {
  const [matchUsage, setMatchUsage] = useState<MatchUsageSummary | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/sos-embeddings/backfill", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (cancelled || !json?.ok) return;
        const daily = (json.stats?.daily || {}) as Record<string, number>;
        const todayKey = getHkDateKey(0);
        const today = Number(daily[todayKey]) || 0;
        let last7Days = 0;
        for (let i = 0; i < 7; i += 1) {
          last7Days += Number(daily[getHkDateKey(i)]) || 0;
        }
        setMatchUsage({
          today,
          last7Days,
          total: Number(json.stats?.total) || 0,
          indexedPets: Number(json.indexed_pets) || 0,
          missingPets: Number(json.missing_pets) || 0,
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="mb-4 rounded-3xl border border-sky-200 bg-gradient-to-br from-sky-50/90 via-white to-indigo-50/60 p-4 shadow-sm md:p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-black text-slate-900">📊 流量數據（Vercel Web Analytics）</h2>
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-black text-emerald-800">
              ✅ 全站已接入
            </span>
          </div>
          <p className="text-xs font-semibold leading-relaxed text-slate-700">
            全站已接入 Vercel Web Analytics（免費版），自動統計<strong>今日／過去 7 日／過去 30 日</strong>嘅訪客數（Visitors）、瀏覽量（Page Views）、<strong>熱門頁面頭 5 位</strong>、<strong>流量來源頭 5 位</strong>（Facebook、Instagram、Google、直接入嚟等）及裝置分佈。
          </p>
          <p className="text-xs leading-relaxed text-slate-500">
            ℹ️ <strong>點解唔直接喺呢度顯示數字？</strong>Vercel Web Analytics 免費版未開放外部讀取 API 俾自家後台拉取原始統計，為免顯示假數據或估算數字充數，請直接按右方按鈕去 Vercel 官方流量版面查看實時真數據（首次使用記得喺該頁按「Enable」啟用收集）。
          </p>
          {matchUsage ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-2xl border border-orange-200 bg-orange-50/80 px-3 py-2 text-xs font-bold text-orange-950">
              <span>📷 尋寵相片疑似配對（只記次數、唔存相）：</span>
              <span>今日 {matchUsage.today} 次</span>
              <span>·</span>
              <span>近 7 日 {matchUsage.last7Days} 次</span>
              <span>·</span>
              <span>累計 {matchUsage.total} 次</span>
              <span className="text-orange-700">
                （已建索引個案：{matchUsage.indexedPets} 宗{matchUsage.missingPets > 0 ? `，待補 ${matchUsage.missingPets} 宗` : ""}）
              </span>
            </div>
          ) : null}
        </div>

        <div className="shrink-0">
          <a
            href={VERCEL_ANALYTICS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 px-5 py-3 text-sm font-black text-white shadow-sm transition hover:bg-sky-700 lg:w-auto"
          >
            <span>📊 開啟 Vercel 流量版面</span>
            <span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>
    </section>
  );
}
