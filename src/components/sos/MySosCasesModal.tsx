"use client";

import { useEffect, useState } from "react";

import { formatHongKongDateTime } from "@/components/sos/SosListPrimitives";
import { getDisplayAddress } from "@/lib/pets/display";
import { supabaseBrowser } from "@/lib/supabase/browser";

type MyPetRow = {
  id: string;
  pet_name: string;
  pet_type: string;
  breed: string | null;
  case_type: string;
  status: "pending" | "approved" | "resolved" | "rejected";
  district: string | null;
  location: string;
  manual_address: string | null;
  lost_time: string;
  features: string;
  phone: string;
  enable_privacy?: boolean;
  image_url: string;
  created_at: string;
  rejection_reason?: string | null;
  rejected_at?: string | null;
};

type MySosCasesModalProps = {
  open: boolean;
  onClose: () => void;
  onResolvedCase?: () => void;
};

/**
 * Self-service modal allowing signed-in pet owners to check approval status and mark their lost pet as safely reunited.
 */
export default function MySosCasesModal({ open, onClose, onResolvedCase }: MySosCasesModalProps) {
  const [items, setItems] = useState<MyPetRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [editingRow, setEditingRow] = useState<MyPetRow | null>(null);
  const [editPetName, setEditPetName] = useState("");
  const [editBreed, setEditBreed] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [editFeatures, setEditFeatures] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editPrivacy, setEditPrivacy] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const getAuthHeaders = async () => {
    const headers: Record<string, string> = {};
    try {
      const { data } = await supabaseBrowser().auth.getSession();
      if (data?.session?.access_token) {
        headers.Authorization = `Bearer ${data.session.access_token}`;
      }
    } catch {}
    return headers;
  };

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    const run = async () => {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch("/api/pets/mine", {
          method: "GET",
          cache: "no-store",
          credentials: "include",
          headers,
        });
        const json = (await res.json().catch(() => null)) as { items?: MyPetRow[]; error?: string } | null;
        if (!res.ok) throw new Error(json?.error || "讀取我的報料失敗");
        if (!cancelled) {
          setItems(Array.isArray(json?.items) ? json.items : []);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error && err.message ? err.message : "讀取我的報料失敗");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [open, reloadNonce]);

  if (!open) return null;

  const handleResolve = async (row: MyPetRow) => {
    if (resolvingId) return;
    const ok = window.confirm(`確定要將「${row.pet_name}」標記為「🎉 已平安尋回（結案）」嗎？結案後會自動從急尋地圖下架。`);
    if (!ok) return;
    setResolvingId(row.id);
    setError(null);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch("/api/pets/mine", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ id: row.id, action: "resolve" }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "結案失敗");
      setReloadNonce((n) => n + 1);
      onResolvedCase?.();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "結案失敗");
    } finally {
      setResolvingId(null);
    }
  };

  const openEditRow = (row: MyPetRow) => {
    setEditingRow(row);
    setEditPetName(row.pet_name || "");
    setEditBreed(row.breed || "");
    setEditLocation(row.manual_address || row.location || "");
    setEditFeatures(row.features || "");
    setEditPhone(row.phone || "");
    setEditPrivacy(row.enable_privacy !== false);
  };

  const handleSaveEdit = async () => {
    if (!editingRow || savingEdit) return;
    setSavingEdit(true);
    setError(null);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch("/api/pets/mine", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          id: editingRow.id,
          action: "update",
          pet_name: editPetName,
          breed: editBreed,
          location: editLocation,
          manual_address: editLocation,
          features: editFeatures,
          phone: editPhone,
          enable_privacy: editPrivacy,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "儲存修改失敗");
      setEditingRow(null);
      setReloadNonce((n) => n + 1);
      onResolvedCase?.();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "儲存修改失敗");
    } finally {
      setSavingEdit(false);
    }
  };

  const statusBadge = (status: MyPetRow["status"]) => {
    if (status === "approved") {
      return <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-black text-emerald-700 ring-1 ring-emerald-200">🟢 已上架協尋中</span>;
    }
    if (status === "resolved") {
      return <span className="rounded-full bg-sky-50 px-2.5 py-1 text-[11px] font-black text-sky-700 ring-1 ring-sky-200">🎉 已平安尋回</span>;
    }
    if (status === "rejected") {
      return <span className="rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-black text-rose-700 ring-1 ring-rose-200">❌ 未通過審核</span>;
    }
    return <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-black text-amber-800 ring-1 ring-amber-200">🟠 待管理員審核</span>;
  };

  return (
    <div className="fixed inset-0 z-[1560] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        className="max-h-[85vh] w-full max-w-2xl overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-black/10 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <div className="text-lg font-black text-slate-900">🐾 我的尋寵報料管理</div>
            <div className="mt-0.5 text-xs font-semibold text-slate-500">
              查看審核進度；毛孩平安回家後可一鍵標記結案，即時通知系統下架。
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-black text-slate-800 hover:bg-slate-200"
          >
            關閉
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {error ? (
            <div className="rounded-2xl bg-red-50 px-4 py-3 text-xs font-bold text-red-700 ring-1 ring-red-200">
              {error}
            </div>
          ) : null}

          {loading ? (
            <div className="rounded-2xl bg-slate-50 px-4 py-4 text-sm font-semibold text-slate-500">載入中…</div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 px-4 py-6 text-center text-sm font-semibold text-slate-500">
              你目前尚未提交任何尋寵報料。
            </div>
          ) : (
            items.map((row) => (
              <div key={row.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-black text-slate-900">{row.pet_name}</span>
                      {statusBadge(row.status)}
                    </div>
                    <div className="mt-1 text-xs font-semibold text-slate-600">
                      📍 {row.district ? `${row.district} · ` : ""}{getDisplayAddress(row.location, row.manual_address)}
                    </div>
                    <div className="mt-0.5 text-[11px] font-semibold text-slate-400">
                      ⏰ {formatHongKongDateTime(row.lost_time)}
                    </div>
                    {row.status === "rejected" && row.rejection_reason ? (
                      <div className="mt-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold leading-relaxed text-rose-800">
                        未通過原因：{row.rejection_reason}
                      </div>
                    ) : null}
                  </div>
                  {row.status !== "resolved" && row.status !== "rejected" ? (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => openEditRow(row)}
                        className="rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-black text-slate-800 hover:bg-slate-200"
                      >
                        ✏️ 編輯資料
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleResolve(row)}
                        disabled={resolvingId === row.id}
                        className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-black text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                      >
                        {resolvingId === row.id ? "處理中…" : "🎉 標記已平安尋回"}
                      </button>
                    </div>
                  ) : null}
                </div>
                {editingRow?.id === row.id ? (
                  <div className="mt-3 space-y-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3.5">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <label className="block">
                        <span className="text-xs font-bold text-slate-700">毛孩名字</span>
                        <input
                          value={editPetName}
                          onChange={(e) => setEditPetName(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                        />
                      </label>
                      <label className="block">
                        <span className="text-xs font-bold text-slate-700">品種</span>
                        <input
                          value={editBreed}
                          onChange={(e) => setEditBreed(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                        />
                      </label>
                    </div>
                    <label className="block">
                      <span className="text-xs font-bold text-slate-700">走失／發現地點</span>
                      <input
                        value={editLocation}
                        onChange={(e) => setEditLocation(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-bold text-slate-700">聯絡電話</span>
                      <input
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                      />
                    </label>
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
                      <input
                        type="checkbox"
                        checked={editPrivacy}
                        onChange={(e) => setEditPrivacy(e.target.checked)}
                        className="h-4 w-4 rounded"
                      />
                      唔公開顯示電話號碼（撳聯絡掣先聯絡到）
                    </label>
                    <label className="block">
                      <span className="text-xs font-bold text-slate-700">毛孩特徵與補充</span>
                      <textarea
                        rows={3}
                        value={editFeatures}
                        onChange={(e) => setEditFeatures(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                      />
                    </label>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingRow(null)}
                        className="rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-black text-slate-700"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => void handleSaveEdit()}
                        className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-60"
                      >
                        {savingEdit ? "儲存中…" : "💾 儲存修改"}
                      </button>
                    </div>
                  </div>
                ) : null}
                {row.features ? (
                  <div className="mt-2 line-clamp-2 text-xs font-medium text-slate-600">{row.features}</div>
                ) : null}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
