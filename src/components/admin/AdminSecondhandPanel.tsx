"use client";

import { useEffect, useState } from "react";

import type { SecondhandItemRow } from "@/app/api/secondhand/route";

type Props = {
  showToast: (text: string, tone?: "success" | "error") => void;
};

const STATUS_BADGES: Record<SecondhandItemRow["status"], { label: string; cls: string }> = {
  pending: { label: "⏳ 待審批", cls: "bg-amber-100 text-amber-800" },
  approved: { label: "✅ 出售／贈送中", cls: "bg-emerald-100 text-emerald-800" },
  sold: { label: "📦 已售出／已贈出", cls: "bg-slate-200 text-slate-700" },
  rejected: { label: "❌ 已退回", cls: "bg-red-100 text-red-700" },
};

export default function AdminSecondhandPanel({ showToast }: Props) {
  const [items, setItems] = useState<SecondhandItemRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [filter, setFilter] = useState<"all" | SecondhandItemRow["status"]>("all");
  const [reloadNonce, setReloadNonce] = useState(0);
  const [rejectTarget, setRejectTarget] = useState<SecondhandItemRow | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch("/api/admin/secondhand", { cache: "no-store" });
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          items?: SecondhandItemRow[];
          migrationPending?: boolean;
          error?: string;
        } | null;
        if (cancelled) return;
        if (!res.ok || !json?.ok) throw new Error(json?.error || "讀取二手市集清單失敗");
        setMigrationPending(Boolean(json.migrationPending));
        setItems(Array.isArray(json.items) ? json.items : []);
      } catch (err) {
        if (!cancelled) showToast(err instanceof Error ? err.message : "讀取失敗", "error");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [reloadNonce, showToast]);

  const handleStatusChange = async (id: string, status: SecondhandItemRow["status"], adminNote?: string) => {
    if (busyId) return;
    setBusyId(id);
    try {
      const res = await fetch("/api/admin/secondhand", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status, ...(adminNote !== undefined ? { admin_note: adminNote } : {}) }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; emailNotified?: boolean } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "更新狀態失敗");
      showToast(
        status === "rejected"
          ? json.emailNotified
            ? "已退回並以電郵通知賣家"
            : "已退回並記錄原因"
          : `已更新為：${STATUS_BADGES[status].label}`,
        "success",
      );
      setReloadNonce((n) => n + 1);
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : "更新失敗", "error");
      return false;
    } finally {
      setBusyId("");
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget) return;
    const trimmed = rejectReason.trim();
    if (!trimmed) {
      setRejectError("請先填寫退回原因（必填）。");
      return;
    }
    setRejectError("");
    const ok = await handleStatusChange(rejectTarget.id, "rejected", trimmed);
    if (ok) {
      setRejectTarget(null);
      setRejectReason("");
    }
  };

  const handleDelete = async (item: SecondhandItemRow) => {
    if (!window.confirm(`確定永久刪除「${item.title}」嗎？`)) return;
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/admin/secondhand?id=${encodeURIComponent(item.id)}`, {
        method: "DELETE",
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "刪除失敗");
      showToast("已刪除二手物品", "success");
      setReloadNonce((n) => n + 1);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "刪除失敗", "error");
    } finally {
      setBusyId("");
    }
  };

  const visibleItems = filter === "all" ? items : items.filter((i) => i.status === filter);
  const pendingCount = items.filter((i) => i.status === "pending").length;

  return (
    <div className="space-y-4">
      {migrationPending ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold text-amber-900">
          尚未建立 `secondhand_items` 資料表，請先在 Supabase SQL Editor 執行 `supabase/migrations/049_secondhand_market.sql`。
        </div>
      ) : null}

      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-black text-slate-900">♻️ 二手寵物用品審批與管理</h2>
            {pendingCount > 0 ? (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-black text-amber-800">
                {pendingCount} 件待審批
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(["all", "pending", "approved", "sold", "rejected"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilter(st)}
                className={[
                  "rounded-full px-3 py-1 text-xs font-black",
                  filter === st
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                ].join(" ")}
              >
                {st === "all" ? `全部 (${items.length})` : STATUS_BADGES[st].label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="py-10 text-center text-sm font-semibold text-slate-500">載入中…</div>
        ) : visibleItems.length === 0 ? (
          <div className="py-10 text-center text-sm font-semibold text-slate-500">暫無二手市集記錄</div>
        ) : (
          <div className="mt-4 space-y-3">
            {visibleItems.map((item) => {
              const badge = STATUS_BADGES[item.status] ?? STATUS_BADGES.pending;
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200 p-4"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.title}
                        className="h-16 w-16 shrink-0 rounded-xl object-cover"
                      />
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-2xl">
                        ♻️
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black text-slate-900">{item.title}</span>
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-black ${badge.cls}`}>
                          {badge.label}
                        </span>
                        <span className="rounded-full bg-orange-50 px-2.5 py-0.5 text-[11px] font-black text-orange-800">
                          {item.is_free ? "🎁 免費贈送" : `HK$${Number(item.price_hkd).toLocaleString("en-HK")}`}
                        </span>
                        <span className="text-[11px] font-bold text-slate-500">
                          {item.category} · {item.condition} · {item.district}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs font-medium text-slate-600">
                        {item.description}
                      </p>
                      <div className="mt-1 text-[11px] font-semibold text-slate-500">
                        賣家：{item.seller_name || "會員"}
                        {item.whatsapp_number ? ` · WhatsApp ${item.whatsapp_number}` : ""}
                        {item.contact_info ? ` · ${item.contact_info}` : ""}
                      </div>
                      {item.status === "rejected" && item.admin_note ? (
                        <div className="mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-800">
                          退回原因：{item.admin_note}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.status !== "approved" ? (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleStatusChange(item.id, "approved")}
                        className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-60"
                      >
                        ✅ 批准上架
                      </button>
                    ) : null}
                    {item.status !== "sold" ? (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleStatusChange(item.id, "sold")}
                        className="rounded-xl bg-slate-700 px-3 py-1.5 text-xs font-black text-white hover:bg-slate-800 disabled:opacity-60"
                      >
                        標記已售
                      </button>
                    ) : null}
                    {item.status !== "rejected" ? (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => {
                          setRejectTarget(item);
                          setRejectReason(item.admin_note || "");
                          setRejectError("");
                        }}
                        className="rounded-xl bg-amber-100 px-3 py-1.5 text-xs font-black text-amber-900 hover:bg-amber-200 disabled:opacity-60"
                      >
                        退回（填原因）
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleDelete(item)}
                      className="rounded-xl bg-red-50 px-3 py-1.5 text-xs font-black text-red-700 hover:bg-red-100 disabled:opacity-60"
                    >
                      刪除
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {rejectTarget ? (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="secondhand-reject-modal-title"
          onClick={() => {
            if (!busyId) setRejectTarget(null);
          }}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="secondhand-reject-modal-title" className="text-lg font-black text-slate-900">
              退回市集物品：{rejectTarget.title}
            </h3>
            <p className="mt-1.5 text-sm font-semibold text-slate-600">
              退回原因會記錄喺系統並以電郵通知賣家，請揀選或輸入清楚嘅原因。
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {[
                "資料不足，請補充物品狀態、尺寸或交收方式",
                "相片唔清晰，請重新上載實物相片",
                "物品屬於違禁品、已開封過期食品或處方藥物",
                "重複發佈相同物品",
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setRejectReason(preset);
                    setRejectError("");
                  }}
                  className="min-h-[36px] rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-amber-50 hover:border-amber-300"
                >
                  {preset}
                </button>
              ))}
            </div>
            <label className="mt-4 block">
              <span className="text-sm font-black text-slate-800">退回原因（必填）</span>
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => {
                  setRejectReason(e.target.value);
                  if (rejectError) setRejectError("");
                }}
                placeholder="請輸入退回原因，例如：請補充實物相片及交收地點…"
                className="mt-2 w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-base font-medium text-slate-900 outline-none focus:border-amber-500"
              />
            </label>
            {rejectError ? (
              <div className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-700">
                {rejectError}
              </div>
            ) : null}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => setRejectTarget(null)}
                className="min-h-[44px] rounded-2xl bg-slate-100 px-4 py-2.5 text-sm font-black text-slate-700 hover:bg-slate-200 disabled:opacity-60"
              >
                取消
              </button>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => void handleConfirmReject()}
                className="min-h-[44px] rounded-2xl bg-amber-600 px-5 py-2.5 text-sm font-black text-white shadow-sm hover:bg-amber-700 disabled:opacity-60"
              >
                {busyId === rejectTarget.id ? "處理中…" : "確認退回並通知用戶"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
