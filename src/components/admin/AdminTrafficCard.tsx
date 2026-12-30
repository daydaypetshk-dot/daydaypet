"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const VERCEL_ANALYTICS_URL =
  process.env.NEXT_PUBLIC_VERCEL_ANALYTICS_URL ||
  "https://vercel.com/sheungs-projects/trae_daydaypet202605_9um9/analytics";

type EmbeddingErrorEntry = {
  pet_id: string;
  error: string;
  failed_at: string;
};

type MatchUsageSummary = {
  today: number;
  last7Days: number;
  total: number;
  indexedPets: number;
  missingPets: number;
  recentErrors: EmbeddingErrorEntry[];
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
  const [syncingMissing, setSyncingMissing] = useState(false);
  const [syncNotice, setSyncNotice] = useState("");
  const autoReconciledRef = useRef(false);

  const loadUsage = useCallback(async () => {
    try {
      const r = await fetch("/api/admin/sos-embeddings/backfill", { cache: "no-store" });
      if (!r.ok) return null;
      const json = await r.json();
      if (!json?.ok) return null;
      const daily = (json.stats?.daily || {}) as Record<string, number>;
      const todayKey = getHkDateKey(0);
      const today = Number(daily[todayKey]) || 0;
      let last7Days = 0;
      for (let i = 0; i < 7; i += 1) {
        last7Days += Number(daily[getHkDateKey(i)]) || 0;
      }
      const summary: MatchUsageSummary = {
        today,
        last7Days,
        total: Number(json.stats?.total) || 0,
        indexedPets: Number(json.indexed_pets) || 0,
        missingPets: Number(json.missing_pets) || 0,
        recentErrors: Array.isArray(json.recent_errors) ? json.recent_errors : [],
      };
      setMatchUsage(summary);
      return summary;
    } catch {
      return null;
    }
  }, []);

  const runReconcile = useCallback(async (isAuto = false) => {
    setSyncingMissing(true);
    setSyncNotice(isAuto ? "偵測到有相片待補索引，正自動補建…" : "正在補建相片配對索引…");
    try {
      const res = await fetch("/api/admin/sos-embeddings/backfill", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limit: 35 }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        processed_pets?: number;
        failed_images?: number;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setSyncNotice(`⚠️ 補建索引失敗：${json.error || `HTTP ${res.status}`}`);
      } else if ((json.failed_images || 0) > 0) {
        setSyncNotice(`⚠️ 已處理 ${json.processed_pets || 0} 宗，但有 ${json.failed_images} 張相失敗，請查看下方紀錄。`);
      } else {
        setSyncNotice(`✅ 已自動補齊 ${json.processed_pets || 0} 宗相片索引！`);
      }
      await loadUsage();
    } catch {
      setSyncNotice("⚠️ 補建索引請求失敗，請稍後重試。");
    } finally {
      setSyncingMissing(false);
    }
  }, [loadUsage]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const summary = await loadUsage();
      if (cancelled || !summary) return;
      // Auto-reconcile fallback: whenever admin opens dashboard and missingPets > 0, backfill automatically
      if (summary.missingPets > 0 && !autoReconciledRef.current) {
        autoReconciledRef.current = true;
        await runReconcile(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadUsage, runReconcile]);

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
            <div className="mt-2 space-y-1.5 rounded-2xl border border-orange-200 bg-orange-50/80 px-3 py-2 text-xs font-bold text-orange-950">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span>📷 尋寵相片疑似配對（只記次數、唔存相）：</span>
                  <span>今日 {matchUsage.today} 次</span>
                  <span>·</span>
                  <span>近 7 日 {matchUsage.last7Days} 次</span>
                  <span>·</span>
                  <span>累計 {matchUsage.total} 次</span>
                  <span className={matchUsage.missingPets > 0 ? "text-rose-700" : "text-emerald-800"}>
                    （已建索引個案：{matchUsage.indexedPets} 宗，待補 {matchUsage.missingPets} 宗）
                  </span>
                </div>
                {matchUsage.missingPets > 0 ? (
                  <button
                    type="button"
                    disabled={syncingMissing}
                    onClick={() => void runReconcile(false)}
                    className="rounded-xl bg-orange-600 px-2.5 py-1 text-[11px] font-black text-white hover:bg-orange-700 disabled:opacity-60"
                  >
                    {syncingMissing ? "補建中…" : "🔄 立即補建索引"}
                  </button>
                ) : null}
              </div>
              {syncNotice ? (
                <div className="text-[11px] font-semibold text-orange-900">{syncNotice}</div>
              ) : null}
              {matchUsage.recentErrors.length > 0 ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-800">
                  ⚠️ 最近建索引失敗紀錄（{matchUsage.recentErrors.length} 宗）：
                  {matchUsage.recentErrors.slice(0, 3).map((e) => (
                    <div key={`${e.pet_id}-${e.failed_at}`}>
                      • 個案 {e.pet_id.slice(0, 8)}…：{e.error}
                    </div>
                  ))}
                </div>
              ) : null}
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
