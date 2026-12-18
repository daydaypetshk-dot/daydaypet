"use client";

import { useEffect, useState } from "react";

type AdminCouponItem = {
  id: string;
  place_id: string;
  title: string;
  discount_label: string;
  description: string | null;
  terms: string | null;
  total_quota: number | null;
  claimed_count: number;
  redeemed_count: number;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
  place?: { id: string; name: string; district: string; plan_tier: string } | null;
};

export default function AdminCouponsPage() {
  const [items, setItems] = useState<AdminCouponItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState("");
  const [query, setQuery] = useState("");

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/coupons", { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; items?: AdminCouponItem[]; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "載入優惠券失敗");
      setItems(Array.isArray(json.items) ? json.items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "載入失敗");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const toggleActive = async (item: AdminCouponItem) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      const res = await fetch("/api/admin/coupons", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, is_active: !item.is_active }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "更新狀態失敗");
      setItems((prev) => prev.map((c) => (c.id === item.id ? { ...c, is_active: !c.is_active } : c)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "更新失敗");
    } finally {
      setBusyId("");
    }
  };

  const handleDelete = async (item: AdminCouponItem) => {
    if (busyId) return;
    const ok = window.confirm(`確定要永久刪除「${item.title}」（${item.place?.name || "未知商戶"}）？此操作無法還原。`);
    if (!ok) return;
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/admin/coupons?id=${encodeURIComponent(item.id)}`, { method: "DELETE" });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "刪除失敗");
      setItems((prev) => prev.filter((c) => c.id !== item.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "刪除失敗");
    } finally {
      setBusyId("");
    }
  };

  const filtered = items.filter((it) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${it.title} ${it.discount_label} ${it.place?.name || ""} ${it.place?.district || ""}`.toLowerCase().includes(q);
  });

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900">🎟️ 商戶優惠券管理</h1>
          <p className="mt-1 text-sm font-semibold text-slate-600">
            檢視全站所有商戶發佈嘅優惠券、領取／使用數據，並可即時上架、暫停或刪除。
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-2xl bg-slate-900 px-4 py-2.5 text-sm font-black text-white hover:bg-slate-800"
        >
          🔄 重新載入
        </button>
      </div>

      <div className="mt-4">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜尋優惠券標題、商戶名或地區..."
          className="w-full max-w-md rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-500"
        />
      </div>

      {error ? (
        <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-800">
          {error}
        </div>
      ) : null}

      <div className="mt-5 space-y-3">
        {loading ? (
          <div className="rounded-2xl bg-white p-6 text-sm font-bold text-slate-500 ring-1 ring-slate-200">
            載入優惠券中...
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl bg-white p-8 text-center text-sm font-bold text-slate-500 ring-1 ring-slate-200">
            暫時未有任何商戶優惠券。
          </div>
        ) : (
          filtered.map((item) => {
            const remaining =
              item.total_quota != null ? Math.max(0, item.total_quota - (item.claimed_count || 0)) : null;
            return (
              <div
                key={item.id}
                className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-black text-orange-800">
                      {item.discount_label}
                    </span>
                    <span className="text-base font-black text-slate-900">{item.title}</span>
                    <span
                      className={[
                        "rounded-full px-2.5 py-0.5 text-xs font-black",
                        item.is_active ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700",
                      ].join(" ")}
                    >
                      {item.is_active ? "🟢 派發中" : "⏸️ 已下架"}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-slate-600">
                    🏪 {item.place?.name || "未知商戶"}（{item.place?.district || "全港"}）
                  </div>
                  <div className="text-xs font-bold text-slate-700">
                    已領取：{item.claimed_count || 0} 張 ｜ 已使用：{item.redeemed_count || 0} 張
                    {item.total_quota != null ? ` ｜ 總數：${item.total_quota} 張（剩餘 ${remaining} 張）` : " ｜ 不限張數"}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void toggleActive(item)}
                    className={[
                      "rounded-xl px-3.5 py-2 text-xs font-black text-white shadow-sm disabled:opacity-60",
                      item.is_active ? "bg-amber-600 hover:bg-amber-700" : "bg-emerald-600 hover:bg-emerald-700",
                    ].join(" ")}
                  >
                    {item.is_active ? "⏸️ 暫停下架" : "✅ 重新上架"}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void handleDelete(item)}
                    className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-black text-white shadow-sm hover:bg-rose-700 disabled:opacity-60"
                  >
                    🗑️ 刪除
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </main>
  );
}
