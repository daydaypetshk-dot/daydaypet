"use client";

import { useEffect, useState } from "react";

import type { MerchantAnalyticsSummary } from "@/app/api/merchant/analytics/route";

type Props = {
  placeId: string;
  placeName: string;
};

export default function MerchantAnalyticsCard({ placeId, placeName }: Props) {
  const [summary, setSummary] = useState<MerchantAnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);

  useEffect(() => {
    if (!placeId) return;
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch(
          `/api/merchant/analytics?placeId=${encodeURIComponent(placeId)}`,
          { cache: "no-store" },
        );
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          migrationPending?: boolean;
          summary?: MerchantAnalyticsSummary;
        } | null;
        if (!cancelled && res.ok && json?.ok) {
          setMigrationPending(Boolean(json.migrationPending));
          setSummary(json.summary ?? null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [placeId]);

  const d = summary?.days30;

  return (
    <section className="rounded-3xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/60 via-white to-orange-50/40 p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-black text-slate-900">📊 近 30 日商戶成效數據 — {placeName}</h3>
          <p className="mt-0.5 text-xs font-semibold text-slate-500">
            即時追蹤日日寵為你帶來的專頁瀏覽、電話查詢、導航到店及 E-Shop WhatsApp 落單次數
          </p>
        </div>
        <a
          href={`/guide/${encodeURIComponent(placeId)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-xl bg-white px-3 py-1.5 text-xs font-black text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-50"
        >
          🔗 開啟商戶 SEO 專頁 ↗
        </a>
      </div>

      {migrationPending ? (
        <div className="mt-3 rounded-2xl bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-900 ring-1 ring-amber-200">
          尚未建立 `guide_place_events` 數據表，請執行 `supabase/migrations/050_merchant_analytics.sql`。
        </div>
      ) : null}

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/80">
          <div className="text-[11px] font-bold text-slate-500">👀 專頁瀏覽</div>
          <div className="mt-1 text-2xl font-black text-slate-900">
            {loading ? "…" : (d?.view ?? 0)}
          </div>
        </div>
        <div className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/80">
          <div className="text-[11px] font-bold text-slate-500">📞 致電查詢</div>
          <div className="mt-1 text-2xl font-black text-emerald-700">
            {loading ? "…" : (d?.call ?? 0)}
          </div>
        </div>
        <div className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/80">
          <div className="text-[11px] font-bold text-slate-500">🧭 導航到店</div>
          <div className="mt-1 text-2xl font-black text-sky-700">
            {loading ? "…" : (d?.navigate ?? 0)}
          </div>
        </div>
        <div className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/80">
          <div className="text-[11px] font-bold text-slate-500">💬 WhatsApp 落單</div>
          <div className="mt-1 text-2xl font-black text-orange-600">
            {loading ? "…" : (d?.whatsapp_order ?? 0)}
          </div>
        </div>
        <div className="rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/80">
          <div className="text-[11px] font-bold text-slate-500">🛒 網店／預約</div>
          <div className="mt-1 text-2xl font-black text-violet-700">
            {loading ? "…" : (d ? d.shop_click + d.booking + d.website : 0)}
          </div>
        </div>
      </div>
    </section>
  );
}
