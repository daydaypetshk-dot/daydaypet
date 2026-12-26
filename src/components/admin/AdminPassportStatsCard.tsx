"use client";

import { useEffect, useState } from "react";

type PassportStats = {
  totalRegistered: number;
  foundingIssued: number;
  foundingLimit: number;
  foundingRemaining: number;
};

export default function AdminPassportStatsCard() {
  const [stats, setStats] = useState<PassportStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/passport-stats", { cache: "no-store" })
      .then((res) => res.json())
      .then((json: Partial<PassportStats> & { ok?: boolean }) => {
        if (!active || !json?.ok) return;
        setStats({
          totalRegistered: Number(json.totalRegistered ?? 0),
          foundingIssued: Number(json.foundingIssued ?? 0),
          foundingLimit: Number(json.foundingLimit ?? 300),
          foundingRemaining: Number(json.foundingRemaining ?? 300),
        });
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const pct =
    stats && stats.foundingLimit > 0
      ? Math.min(100, Math.round((stats.foundingIssued / stats.foundingLimit) * 100))
      : 0;

  return (
    <section className="mb-4 rounded-3xl border border-amber-200 bg-gradient-to-br from-amber-50/90 via-white to-orange-50/60 p-4 shadow-sm md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-black text-slate-900">
              🏅 毛孩護照・創站會員徽章名額（首 300 本）
            </h2>
            {stats && stats.foundingRemaining === 0 ? (
              <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-black text-rose-800">
                已全數派發完畢
              </span>
            ) : (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-black text-amber-900">
                派發中（第 301 本起自動停止）
              </span>
            )}
          </div>
          <p className="mt-1 text-xs font-semibold text-slate-600">
            每本完成登記嘅毛孩護照自動順序獲派獨立編號（No. 000001 起），首 300 本自動附金色「創站會員 FOUNDING MEMBER」徽章。
          </p>
        </div>

        {loading ? (
          <div className="text-xs font-bold text-slate-500">讀取統計中…</div>
        ) : stats ? (
          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-2xl border border-amber-200 bg-white px-4 py-2 text-center shadow-sm">
              <div className="text-[11px] font-bold text-slate-500">已派發創站徽章</div>
              <div className="text-xl font-black text-amber-700">
                {stats.foundingIssued} <span className="text-xs text-slate-400">/ {stats.foundingLimit}</span>
              </div>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-white px-4 py-2 text-center shadow-sm">
              <div className="text-[11px] font-bold text-slate-500">剩餘創站名額</div>
              <div className="text-xl font-black text-emerald-700">{stats.foundingRemaining}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-center shadow-sm">
              <div className="text-[11px] font-bold text-slate-500">全站總護照數</div>
              <div className="text-xl font-black text-slate-900">{stats.totalRegistered}</div>
            </div>
          </div>
        ) : null}
      </div>

      {stats ? (
        <div className="mt-3">
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-amber-100">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      ) : null}
    </section>
  );
}
