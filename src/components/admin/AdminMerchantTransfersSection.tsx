"use client";

import { useCallback, useEffect, useState } from "react";
import type { MerchantTransferRecord } from "@/lib/merchant/transfers";

type EnrichedTransfer = MerchantTransferRecord & { signed_proof_url?: string | null };

const STATUS_META: Record<MerchantTransferRecord["status"], { label: string; cls: string }> = {
  pending_admin: { label: "⏳ 待管理員核實", cls: "bg-amber-100 text-amber-900" },
  pending_owner_confirm: { label: "📧 待原負責人確認", cls: "bg-sky-100 text-sky-900" },
  completed: { label: "✅ 已完成轉手", cls: "bg-emerald-100 text-emerald-900" },
  rejected: { label: "❌ 未通過／已拒絕", cls: "bg-red-100 text-red-800" },
  expired: { label: "⏰ 已過期", cls: "bg-slate-200 text-slate-700" },
};

export default function AdminMerchantTransfersSection({
  visible,
  showToast,
}: {
  visible: boolean;
  showToast: (msg: string, tone?: "error" | "success") => void;
}) {
  const [items, setItems] = useState<EnrichedTransfer[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [rejectTarget, setRejectTarget] = useState<EnrichedTransfer | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/merchant-transfers", { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; items?: EnrichedTransfer[]; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "讀取轉手申請失敗");
      setItems(Array.isArray(json.items) ? json.items : []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "讀取失敗", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (visible) void load();
  }, [visible, load]);

  if (!visible) return null;

  const handleApproveSendConfirm = async (item: EnrichedTransfer) => {
    if (busyId) return;
    if (!window.confirm(`確定已核實「${item.place_name}」轉手證明，並寄確認信俾原負責人（${item.from_email}）確認同意？`)) return;
    setBusyId(item.id);
    try {
      const res = await fetch("/api/admin/merchant-transfers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, action: "approve_send_confirm" }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "發送確認信失敗");
      showToast("✅ 已寄出限時確認連結俾原負責人，待對方確認後完成轉手。", "success");
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "操作失敗", "error");
    } finally {
      setBusyId("");
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget || busyId) return;
    if (!rejectReason.trim()) {
      showToast("請輸入未通過原因", "error");
      return;
    }
    setBusyId(rejectTarget.id);
    try {
      const res = await fetch("/api/admin/merchant-transfers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: rejectTarget.id, action: "reject", admin_note: rejectReason.trim() }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "操作失敗");
      showToast("已標記未通過並電郵通知申請人", "success");
      setRejectTarget(null);
      setRejectReason("");
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "操作失敗", "error");
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="mb-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-black text-slate-900">🔄 商戶轉手／更改負責人申請與審批紀錄</h3>
          <p className="mt-0.5 text-xs font-semibold text-slate-500">
            管理員核實證明後，系統會寄 72 小時限時確認連結俾原負責人確認，原負責人唔確認唔會完成轉手。
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-black text-slate-800 hover:bg-slate-200"
        >
          {loading ? "讀取中…" : "重新整理"}
        </button>
      </div>

      {items.length === 0 ? (
        <div className="mt-4 rounded-2xl bg-slate-50 p-5 text-center text-xs font-semibold text-slate-500">
          目前未有商戶轉手申請紀錄。
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {items.map((item) => {
            const st = STATUS_META[item.status] ?? STATUS_META.pending_admin;
            return (
              <div key={item.id} className="flex flex-col gap-3 rounded-2xl border border-slate-200 p-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-black text-slate-900">{item.place_name}</span>
                    <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-black ${st.cls}`}>
                      {st.label}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-slate-600">
                    原負責人：{item.from_email} ➔ 新負責人：{item.to_name}（{item.to_email} / {item.to_phone}）
                  </div>
                  <div className="text-xs font-medium text-slate-600">證明說明：{item.proof_note}</div>
                  {item.signed_proof_url ? (
                    <a href={item.signed_proof_url} target="_blank" rel="noopener noreferrer" className="inline-block text-xs font-black text-sky-700 underline">
                      📎 查看證明文件 ↗
                    </a>
                  ) : null}
                  {item.approved_by_email ? (
                    <div className="text-[11px] font-semibold text-slate-500">
                      審批人：{item.approved_by_email}
                      {item.approved_at ? ` · 審批時間：${new Date(item.approved_at).toLocaleString("zh-HK")}` : ""}
                      {item.completed_at ? ` · 完成時間：${new Date(item.completed_at).toLocaleString("zh-HK")}` : ""}
                    </div>
                  ) : null}
                  {item.admin_note ? (
                    <div className="text-xs font-bold text-slate-700">備註：{item.admin_note}</div>
                  ) : null}
                </div>

                {item.status === "pending_admin" ? (
                  <div className="flex w-full flex-wrap items-center gap-2 border-t border-slate-100 pt-3 lg:w-auto lg:border-t-0 lg:pt-0">
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleApproveSendConfirm(item)}
                      className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      ✅ 核實並寄原負責人確認信
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => {
                        setRejectTarget(item);
                        setRejectReason("");
                      }}
                      className="rounded-xl bg-amber-100 px-3.5 py-2 text-xs font-black text-amber-900 hover:bg-amber-200 disabled:opacity-60"
                    >
                      未通過（填原因）
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {rejectTarget ? (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" onClick={() => setRejectTarget(null)}>
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h4 className="text-lg font-black text-slate-900">未通過轉手申請：{rejectTarget.place_name}</h4>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="請填寫未通過原因（會電郵通知申請人）…"
              className="mt-3 w-full rounded-2xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setRejectTarget(null)} className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-black text-slate-700">取消</button>
              <button type="button" disabled={Boolean(busyId)} onClick={() => void handleConfirmReject()} className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-black text-white">確認未通過</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
