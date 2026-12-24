"use client";

const VERCEL_ANALYTICS_URL =
  process.env.NEXT_PUBLIC_VERCEL_ANALYTICS_URL ||
  "https://vercel.com/sheungs-projects/trae_daydaypet202605_9um9/analytics";

export default function AdminTrafficCard() {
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
