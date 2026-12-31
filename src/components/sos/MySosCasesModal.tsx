"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { formatHongKongDateTime } from "@/components/sos/SosListPrimitives";
import { getDisplayAddress } from "@/lib/pets/display";
import { uploadPetImage, validatePetImageFile } from "@/lib/pets/image-upload";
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
 * Self-service modal allowing signed-in pet owners (including claimed cases)
 * to edit case details (phone, location, features, photo) and mark as reunited.
 */
export default function MySosCasesModal({ open, onClose, onResolvedCase }: MySosCasesModalProps) {
  const [items, setItems] = useState<MyPetRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  const [editingRow, setEditingRow] = useState<MyPetRow | null>(null);
  const [editPetName, setEditPetName] = useState("");
  const [editBreed, setEditBreed] = useState("");
  const [editLocation, setEditLocation] = useState("");
  const [editFeatures, setEditFeatures] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editPrivacy, setEditPrivacy] = useState(true);
  const [editImageUrl, setEditImageUrl] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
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
    const ok = window.confirm(
      `確定要將「${row.pet_name}」標記為「🎉 已平安尋回（結案）」嗎？結案後會自動從急尋地圖下架。`,
    );
    if (!ok) return;
    setResolvingId(row.id);
    setError(null);
    setSuccessMsg(null);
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
      setSuccessMsg(`🎉 已將「${row.pet_name}」標記為平安尋回！`);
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
    setEditPrivacy(row.enable_privacy === true);
    setEditImageUrl(row.image_url || "");
    setEditError(null);
    setSuccessMsg(null);
  };

  const handlePhotoUpload = async (file?: File) => {
    if (!file || uploadingPhoto) return;
    setEditError(null);
    setUploadingPhoto(true);
    try {
      validatePetImageFile(file);
      const uploadedUrl = await uploadPetImage(supabaseBrowser(), file, {
        folder: "pets",
        bucket: "pet-images",
      });
      setEditImageUrl(uploadedUrl);
    } catch (err) {
      setEditError(err instanceof Error && err.message ? err.message : "相片上載失敗，請重試。");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editingRow || savingEdit || uploadingPhoto) return;
    if (!editPetName.trim()) {
      setEditError("請填寫毛孩名字。");
      return;
    }
    if (!editLocation.trim()) {
      setEditError("請填寫走失／發現地點。");
      return;
    }

    setSavingEdit(true);
    setEditError(null);
    setError(null);
    setSuccessMsg(null);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch("/api/pets/mine", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          id: editingRow.id,
          action: "update",
          pet_name: editPetName.trim(),
          breed: editBreed.trim(),
          location: editLocation.trim(),
          manual_address: editLocation.trim(),
          features: editFeatures.trim(),
          phone: editPhone.trim(),
          enable_privacy: editPrivacy,
          ...(editImageUrl.trim() ? { image_url: editImageUrl.trim() } : {}),
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        item?: MyPetRow;
        error?: string;
      } | null;
      if (!res.ok || !json?.ok || !json.item) {
        throw new Error(json?.error || `儲存修改失敗（HTTP ${res.status}）`);
      }

      // Immediately reflect persisted DB row in local state AND re-fetch from server
      const savedItem = json.item;
      setItems((prev) => prev.map((r) => (r.id === savedItem.id ? { ...r, ...savedItem } : r)));
      setEditingRow(null);
      setSuccessMsg(`✅ 已成功儲存「${savedItem.pet_name}」嘅最新資料並同步至尋寵地圖！`);
      setReloadNonce((n) => n + 1);
      onResolvedCase?.();
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "儲存修改失敗，請稍後再試。";
      setEditError(msg);
      setError(msg);
    } finally {
      setSavingEdit(false);
    }
  };

  const statusBadge = (status: MyPetRow["status"]) => {
    if (status === "approved") {
      return (
        <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-black text-emerald-700 ring-1 ring-emerald-200">
          🟢 已上架協尋中
        </span>
      );
    }
    if (status === "resolved") {
      return (
        <span className="rounded-full bg-sky-50 px-2.5 py-1 text-[11px] font-black text-sky-700 ring-1 ring-sky-200">
          🎉 已平安尋回
        </span>
      );
    }
    if (status === "rejected") {
      return (
        <span className="rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-black text-rose-700 ring-1 ring-rose-200">
          ❌ 未通過審核
        </span>
      );
    }
    return (
      <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-black text-amber-800 ring-1 ring-amber-200">
        🟠 待管理員審核
      </span>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[1560] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-black/10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <div className="text-lg font-black text-slate-900">🐾 我的尋寵報料管理</div>
            <div className="mt-0.5 text-xs font-semibold text-slate-500">
              隨時編輯資料、補加相片或聯絡電話；毛孩平安回家後可一鍵標記結案。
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

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {successMsg ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-black text-emerald-800">
              {successMsg}
            </div>
          ) : null}

          {error ? (
            <div className="rounded-2xl bg-red-50 px-4 py-3 text-xs font-bold text-red-700 ring-1 ring-red-200">
              ⚠️ {error}
            </div>
          ) : null}

          {loading ? (
            <div className="rounded-2xl bg-slate-50 px-4 py-4 text-sm font-semibold text-slate-500">
              載入中…
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 px-4 py-6 text-center text-sm font-semibold text-slate-500">
              你目前尚未提交或認領任何尋寵個案。
            </div>
          ) : (
            items.map((row) => (
              <div key={row.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    {row.image_url ? (
                      <img
                        src={row.image_url}
                        alt={row.pet_name}
                        className="h-16 w-16 shrink-0 rounded-xl border border-slate-200 object-cover"
                      />
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs font-bold text-slate-400">
                        無相
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-black text-slate-900">{row.pet_name}</span>
                        {statusBadge(row.status)}
                      </div>
                      <div className="mt-1 text-xs font-semibold text-slate-600">
                        📍 {row.district ? `${row.district} · ` : ""}
                        {getDisplayAddress(row.location, row.manual_address)}
                      </div>
                      <div className="mt-0.5 text-xs font-semibold text-slate-600">
                        📞 聯絡電話：
                        {row.phone ? (
                          <span>
                            {row.phone}
                            <span className="ml-1 text-[11px] text-slate-400">
                              （{row.enable_privacy ? "已隱藏號碼" : "公開顯示"}）
                            </span>
                          </span>
                        ) : (
                          <span className="text-slate-400">未填寫</span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] font-semibold text-slate-400">
                        ⏰ {formatHongKongDateTime(row.lost_time)}
                        {row.status === "approved" ? (
                          <>
                            {" · "}
                            <Link
                              href={`/sos/${encodeURIComponent(row.id)}`}
                              target="_blank"
                              className="font-bold text-sky-700 underline"
                            >
                              查看公開個案頁 ↗
                            </Link>
                          </>
                        ) : null}
                      </div>
                      {row.status === "rejected" && row.rejection_reason ? (
                        <div className="mt-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold leading-relaxed text-rose-800">
                          未通過原因：{row.rejection_reason}
                        </div>
                      ) : null}
                    </div>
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
                  <div className="mt-3 space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <label className="block">
                        <span className="text-xs font-bold text-slate-700">毛孩名字 *</span>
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
                      <span className="text-xs font-bold text-slate-700">走失／發現地點 *</span>
                      <input
                        value={editLocation}
                        onChange={(e) => setEditLocation(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                      />
                    </label>

                    <label className="block">
                      <span className="text-xs font-bold text-slate-700">聯絡電話（選填，8 位香港電話）</span>
                      <input
                        type="tel"
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                        placeholder="例：9123 4567"
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                      />
                    </label>

                    <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700">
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

                    <div>
                      <span className="block text-xs font-bold text-slate-700">毛孩相片</span>
                      <div className="mt-1.5 flex flex-wrap items-center gap-3">
                        {editImageUrl ? (
                          <img
                            src={editImageUrl}
                            alt="相片預覽"
                            className="h-16 w-16 rounded-xl border border-slate-200 object-cover"
                          />
                        ) : null}
                        <label className="inline-flex min-h-[40px] cursor-pointer items-center rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-black text-slate-800 hover:bg-slate-50">
                          {uploadingPhoto ? "上載相片中…" : editImageUrl ? "📷 更換相片" : "📷 上載毛孩相片"}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              void handlePhotoUpload(e.target.files?.[0]);
                              e.target.value = "";
                            }}
                          />
                        </label>
                      </div>
                    </div>

                    {editError ? (
                      <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700">
                        ⚠️ {editError}
                      </div>
                    ) : null}

                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingRow(null);
                          setEditError(null);
                        }}
                        className="rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-black text-slate-700"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        disabled={savingEdit || uploadingPhoto}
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
