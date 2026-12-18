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
  rejected: { label: "❌ 未通過／已下架", cls: "bg-red-100 text-red-700" },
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
  const [editTarget, setEditTarget] = useState<SecondhandItemRow | null>(null);
  const [editForm, setEditForm] = useState({ title: "", price_hkd: "0", is_free: false, condition: "", district: "", description: "", whatsapp_number: "", contact_info: "" });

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
      setRejectError("請先填寫原因（必填）。");
      return;
    }
    setRejectError("");
    const ok = await handleStatusChange(rejectTarget.id, "rejected", trimmed);
    if (ok) {
      setRejectTarget(null);
      setRejectReason("");
    }
  };

  const handleSaveAdminEdit = async () => {
    if (!editTarget || busyId) return;
    setBusyId(editTarget.id);
    try {
      const res = await fetch("/api/admin/secondhand", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editTarget.id,
          title: editForm.title,
          price_hkd: Number(editForm.price_hkd) || 0,
          is_free: editForm.is_free,
          condition: editForm.condition,
          district: editForm.district,
          description: editForm.description,
          whatsapp_number: editForm.whatsapp_number,
          contact_info: editForm.contact_info,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "儲存失敗");
      showToast("✅ 已更新二手物品資料", "success");
      setEditTarget(null);
      setReloadNonce((n) => n + 1);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "儲存失敗", "error");
    } finally {
      setBusyId("");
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
                  className="flex flex-col gap-3 rounded-2xl border border-slate-200 p-4 lg:flex-row lg:items-start lg:justify-between"
                >
                  <div className="flex w-full min-w-0 flex-1 items-start gap-3">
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
                        <span className="break-words text-base font-black text-slate-900">{item.title}</span>
                        <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-black ${badge.cls}`}>
                          {badge.label}
                        </span>
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-orange-50 px-2.5 py-0.5 text-xs font-black text-orange-800">
                          {item.is_free ? "🎁 免費贈送" : `HK$${Number(item.price_hkd).toLocaleString("en-HK")}`}
                        </span>
                      </div>
                      <div className="mt-1 text-xs font-bold text-slate-500">
                        {item.category} · {item.condition} · {item.district}
                      </div>
                      <p className="mt-1.5 break-words text-sm font-medium text-slate-600">
                        {item.description}
                      </p>
                      <div className="mt-1.5 text-xs font-semibold text-slate-500">
                        賣家：{item.seller_name || "會員"}
                        {item.whatsapp_number ? ` · WhatsApp ${item.whatsapp_number}` : ""}
                        {item.contact_info ? ` · ${item.contact_info}` : ""}
                      </div>
                      {item.status === "rejected" && item.admin_note ? (
                        <div className="mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-800">
                          原因：{item.admin_note}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex w-full flex-wrap items-center gap-2 border-t border-slate-100 pt-3 lg:w-auto lg:shrink-0 lg:border-t-0 lg:pt-0">
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => {
                        setEditTarget(item);
                        setEditForm({
                          title: item.title || "",
                          price_hkd: String(item.price_hkd || 0),
                          is_free: Boolean(item.is_free),
                          condition: item.condition || "",
                          district: item.district || "",
                          description: item.description || "",
                          whatsapp_number: item.whatsapp_number || "",
                          contact_info: item.contact_info || "",
                        });
                      }}
                      className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-black text-slate-800 hover:bg-slate-200 disabled:opacity-60"
                    >
                      ✏️ 編輯
                    </button>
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
                        {item.status === "pending" ? "未通過（填原因）" : "下架（填原因）"}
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

      {editTarget ? (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => { if (!busyId) setEditTarget(null); }}
        >
          <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-black text-slate-900">✏️ 編輯二手物品：{editTarget.title}</h3>
            <div className="mt-4 space-y-3">
              <label className="block">
                <span className="text-xs font-bold text-slate-700">物品標題</span>
                <input value={editForm.title} onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="text-xs font-bold text-slate-700">售價 (HK$)</span>
                  <input type="number" disabled={editForm.is_free} value={editForm.price_hkd} onChange={(e) => setEditForm((f) => ({ ...f, price_hkd: e.target.value }))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold disabled:bg-slate-100" />
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-slate-700">新舊程度</span>
                  <input value={editForm.condition} onChange={(e) => setEditForm((f) => ({ ...f, condition: e.target.value }))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-slate-700">地區</span>
                  <input value={editForm.district} onChange={(e) => setEditForm((f) => ({ ...f, district: e.target.value }))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
                </label>
              </div>
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
                <input type="checkbox" checked={editForm.is_free} onChange={(e) => setEditForm((f) => ({ ...f, is_free: e.target.checked }))} className="h-4 w-4 rounded" />
                免費贈送
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="text-xs font-bold text-slate-700">WhatsApp</span>
                  <input value={editForm.whatsapp_number} onChange={(e) => setEditForm((f) => ({ ...f, whatsapp_number: e.target.value }))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-slate-700">其他聯絡方式</span>
                  <input value={editForm.contact_info} onChange={(e) => setEditForm((f) => ({ ...f, contact_info: e.target.value }))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
                </label>
              </div>
              <label className="block">
                <span className="text-xs font-bold text-slate-700">描述</span>
                <textarea rows={3} value={editForm.description} onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setEditTarget(null)} className="min-h-[44px] rounded-2xl bg-slate-100 px-4 py-2 text-sm font-black text-slate-700">取消</button>
              <button type="button" disabled={Boolean(busyId)} onClick={() => void handleSaveAdminEdit()} className="min-h-[44px] rounded-2xl bg-emerald-600 px-5 py-2 text-sm font-black text-white hover:bg-emerald-700 disabled:opacity-60">💾 儲存修改</button>
            </div>
          </div>
        </div>
      ) : null}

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
              {rejectTarget.status === "pending" ? "未通過市集物品" : "下架市集物品"}：{rejectTarget.title}
            </h3>
            <p className="mt-1.5 text-sm font-semibold text-slate-600">
              原因會記錄喺系統並以電郵通知賣家，請揀選或輸入清楚嘅原因。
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
                {busyId === rejectTarget.id
                  ? "處理中…"
                  : rejectTarget.status === "pending"
                    ? "確認未通過並通知用戶"
                    : "確認下架並通知用戶"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
