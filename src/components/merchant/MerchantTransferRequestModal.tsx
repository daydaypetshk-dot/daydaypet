"use client";

import { useEffect, useState } from "react";

type ClaimedPlaceLite = {
  id: string;
  name: string;
  district: string;
};

export default function MerchantTransferRequestModal({
  open,
  onClose,
  myPlaces,
}: {
  open: boolean;
  onClose: () => void;
  myPlaces?: ClaimedPlaceLite[];
}) {
  const [places, setPlaces] = useState<ClaimedPlaceLite[]>([]);
  const [search, setSearch] = useState("");
  const [placeId, setPlaceId] = useState("");
  const [toName, setToName] = useState("");
  const [toPhone, setToPhone] = useState("");
  const [toEmail, setToEmail] = useState("");
  const [proofNote, setProofNote] = useState("");
  const [proofPath, setProofPath] = useState("");
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [doneRef, setDoneRef] = useState("");

  useEffect(() => {
    if (!open) return;
    if (Array.isArray(myPlaces) && myPlaces.length > 0) {
      setPlaces(myPlaces);
      return;
    }
    // Try loading logged-in merchant's managed places first, then fall back to all claimed places
    Promise.all([
      fetch("/api/merchant/places", { cache: "no-store", credentials: "include" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch("/api/guide-places", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]).then(([mineJson, allJson]) => {
      const mineList = Array.isArray(mineJson?.places) ? mineJson.places : [];
      if (mineList.length > 0) {
        setPlaces(
          mineList.map((p: Record<string, unknown>) => ({
            id: String(p.id),
            name: String(p.name || ""),
            district: String(p.district || ""),
          })),
        );
        return;
      }
      const list = Array.isArray(allJson?.places)
        ? allJson.places
        : Array.isArray(allJson?.items)
          ? allJson.items
          : [];
      const claimed = list
        .filter((p: Record<string, unknown>) => p.business_status === "claimed" || Boolean(p.merchant_id))
        .map((p: Record<string, unknown>) => ({
          id: String(p.id),
          name: String(p.name || ""),
          district: String(p.district || ""),
        }));
      setPlaces(claimed);
    });
  }, [open, myPlaces]);

  if (!open) return null;

  const filtered = places.filter((p) =>
    !search.trim() || `${p.name} ${p.district}`.toLowerCase().includes(search.trim().toLowerCase()),
  );

  const handleUploadProof = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/merchant/claims/upload-proof", { method: "POST", body: fd });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; path?: string; error?: string } | null;
      if (!res.ok || !json?.ok || !json.path) throw new Error(json?.error || "證明文件上載失敗");
      setProofPath(json.path);
    } catch (err) {
      setError(err instanceof Error ? err.message : "上載失敗");
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/merchant/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          place_id: placeId,
          to_name: toName,
          to_phone: toPhone,
          to_email: toEmail,
          proof_note: proofNote,
          proof_path: proofPath || undefined,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; refCode?: string; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "提交失敗");
      setDoneRef(json.refCode || "已提交");
    } catch (err) {
      setError(err instanceof Error ? err.message : "提交失敗");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-black text-slate-900">🔄 申請商戶轉手／更改負責人</h3>
            <p className="mt-1 text-xs font-semibold text-slate-500">
              提交新負責人證明後，管理員會先核實，再寄 72 小時確認信俾原負責人確認同意，原負責人確認後方正式生效。
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-black text-slate-600">✕</button>
        </div>

        {doneRef ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-900">
              ✅ 已收到商戶轉手申請（編號：{doneRef}）！管理員核實後會寄確認信予原負責人，確認後將以電郵通知雙方。
            </div>
            <button type="button" onClick={onClose} className="min-h-[44px] w-full rounded-2xl bg-slate-900 px-4 py-2.5 text-sm font-black text-white">
              完成關閉
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
            <label className="block">
              <span className="text-xs font-black text-slate-700">搜尋並選擇已認領商戶 *</span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="輸入店名篩選…"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
              />
              <select
                required
                value={placeId}
                onChange={(e) => setPlaceId(e.target.value)}
                className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
              >
                <option value="">請選擇需要轉手嘅商戶（共 {filtered.length} 間商戶）</option>
                {filtered.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}（{p.district}）
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-xs font-black text-slate-700">新負責人姓名 *</span>
                <input required value={toName} onChange={(e) => setToName(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
              </label>
              <label className="block">
                <span className="text-xs font-black text-slate-700">新負責人電話 *</span>
                <input required value={toPhone} onChange={(e) => setToPhone(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
              </label>
            </div>

            <label className="block">
              <span className="text-xs font-black text-slate-700">新負責人登入電郵 *</span>
              <input required type="email" value={toEmail} onChange={(e) => setToEmail(e.target.value)} placeholder="new-owner@example.com" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
            </label>

            <label className="block">
              <span className="text-xs font-black text-slate-700">轉手證明說明（如商業登記／轉讓協議） *</span>
              <textarea required rows={3} value={proofNote} onChange={(e) => setProofNote(e.target.value)} placeholder="請簡述轉手原因及提供相關證明資料…" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
            </label>

            <label className="block">
              <span className="text-xs font-black text-slate-700">上載證明文件（選填，存入加密私人空間）</span>
              <input
                type="file"
                accept="image/*,.pdf"
                onChange={(e) => void handleUploadProof(e.target.files?.[0] ?? null)}
                className="mt-1 block w-full text-xs font-semibold text-slate-600"
              />
              {uploading ? <div className="mt-1 text-xs font-bold text-amber-700">上載中…</div> : null}
              {proofPath ? <div className="mt-1 text-xs font-bold text-emerald-700">✅ 已成功上載加密證明文件</div> : null}
            </label>

            {error ? <div className="rounded-xl bg-red-50 p-3 text-xs font-bold text-red-700">{error}</div> : null}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={onClose} className="min-h-[44px] rounded-2xl bg-slate-100 px-4 py-2 text-sm font-black text-slate-700">取消</button>
              <button type="submit" disabled={submitting || uploading} className="min-h-[44px] rounded-2xl bg-emerald-600 px-5 py-2 text-sm font-black text-white hover:bg-emerald-700 disabled:opacity-60">
                {submitting ? "提交中…" : "提交轉手申請"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
