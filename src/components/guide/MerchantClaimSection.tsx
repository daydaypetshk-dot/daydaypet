"use client";

import { useState } from "react";

const PROOF_TYPE_OPTIONS = [
  "商業登記證副本（可遮號碼尾段）",
  "店面相連招牌",
  "商戶名片／官方卡片",
  "其他官方證明文件",
];

type MerchantClaimSectionProps = {
  sectionId: string;
  placeId: string;
  placeName: string;
  claimed: boolean;
  open: boolean;
  onToggleOpen: () => void;
};

export default function MerchantClaimSection({
  sectionId,
  placeId,
  placeName,
  claimed,
  open,
  onToggleOpen,
}: MerchantClaimSectionProps) {
  const [applicantName, setApplicantName] = useState("");
  const [applicantPhone, setApplicantPhone] = useState("");
  const [applicantEmail, setApplicantEmail] = useState("");
  const [proofType, setProofType] = useState(PROOF_TYPE_OPTIONS[0]);
  const [proofPath, setProofPath] = useState("");
  const [proofPreviewUrl, setProofPreviewUrl] = useState("");
  const [uploadingProof, setUploadingProof] = useState(false);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const isDispute = claimed;

  const handleUploadProof = async (file: File | null) => {
    if (!file) return;
    setUploadingProof(true);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/merchant/claims/upload-proof", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; proofPath?: string; error?: string } | null;
      if (!res.ok || !json?.ok || !json.proofPath) {
        throw new Error(json?.error || "證明圖片上載失敗，請稍後再試");
      }
      if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
      setProofPath(json.proofPath);
      setProofPreviewUrl(URL.createObjectURL(file));
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error && err.message ? err.message : "證明圖片上載失敗，請稍後再試",
      });
    } finally {
      setUploadingProof(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || uploadingProof) return;
    if (!proofPath) {
      setFeedback({
        tone: "error",
        text: "請先上載至少一張證明圖片（商業登記證副本、店面連招牌相片或商戶名片）。",
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/merchant/claims", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          placeId,
          applicantName: applicantName.trim(),
          applicantPhone: applicantPhone.trim(),
          applicantEmail: applicantEmail.trim(),
          businessProofNote: note.trim(),
          proofType,
          proofPath,
          claimType: isDispute ? "dispute" : "claim",
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; refCode?: string; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "提交申請失敗");
      const refText = json.refCode ? `（申請編號：${json.refCode}）` : "";
      setFeedback({
        tone: "success",
        text: isDispute
          ? `✅ 已收到你的奪回認領申訴${refText}！管理員會於 1–2 個工作天內核實證明文件及店舖公開電話，核實無誤後將立即轉移商戶管理權限至你的電郵並通知你。`
          : `✅ 已收到你的商戶認領申請${refText}！管理員一般會於 1–2 個工作天內核實證明並透過 WhatsApp／電郵通知；批核後，你直接用剛才填寫嘅電郵或 Google 帳號登入「🏪 商戶中心」即可管理店舖資料及回覆評論。`,
      });
      setApplicantName("");
      setApplicantPhone("");
      setApplicantEmail("");
      if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
      setProofPath("");
      setProofPreviewUrl("");
      setNote("");
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error && err.message ? err.message : "提交申請失敗",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      id={sectionId}
      className={[
        "mt-6 rounded-3xl border p-5 shadow-sm",
        isDispute
          ? "border-rose-200 bg-rose-50/50"
          : "border-amber-200/90 bg-gradient-to-r from-amber-50 via-orange-50/60 to-amber-50/30",
      ].join(" ")}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <span
            className={[
              "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-black ring-1",
              isDispute
                ? "bg-rose-100 text-rose-800 ring-rose-200"
                : "bg-amber-500/15 text-amber-900 ring-amber-300/70",
            ].join(" ")}
          >
            {isDispute ? "🚨 真負責人申訴／奪回認領" : "🏪 商戶合作專區"}
          </span>
          <div className="mt-1.5 text-sm font-black text-slate-900">
            {isDispute
              ? `懷疑「${placeName}」被他人冒認認領？`
              : `你是「${placeName}」負責人？`}
          </div>
          <div className="mt-1 text-xs font-semibold leading-relaxed text-slate-600">
            {isDispute
              ? "如你是此店舖真正負責人，可上載商業登記證或店面招牌證明申請奪回管理權，管理員核實後將立即轉移綁定電郵。"
              : "免開帳號、30 秒免費申請認領！上載簡單證明文件，批核後用同一電郵登入商戶中心即可自助更新資料、發布優惠及回覆評論。"}
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleOpen}
          className={[
            "shrink-0 rounded-xl px-4 py-2.5 text-xs font-black text-white shadow-sm transition",
            isDispute ? "bg-rose-600 hover:bg-rose-700" : "bg-slate-900 hover:bg-slate-800",
          ].join(" ")}
        >
          {open ? "收起申請表" : isDispute ? "提出奪回申訴 →" : "申請免費認領 →"}
        </button>
      </div>

      {open ? (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="mt-4 space-y-3 border-t border-slate-200/80 pt-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              required
              value={applicantName}
              onChange={(e) => setApplicantName(e.target.value)}
              placeholder="聯絡人姓名 *"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
            />
            <input
              required
              value={applicantPhone}
              onChange={(e) => setApplicantPhone(e.target.value)}
              placeholder="聯絡電話 / WhatsApp *"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
            />
            <input
              required
              type="email"
              value={applicantEmail}
              onChange={(e) => setApplicantEmail(e.target.value)}
              placeholder="商戶電郵（日後登入用）*"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
            />
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <div className="text-xs font-black text-slate-800">
              📎 上載負責人證明（必填，至少一張）*
            </div>
            <p className="mt-1 text-[11px] font-semibold leading-relaxed text-slate-600">
              為核實你係店舖負責人，請上載<strong className="text-slate-900">商業登記證副本</strong>（可遮號碼尾段，睇到公司名＋地址即可）、<strong className="text-slate-900">店面相連招牌</strong>，或<strong className="text-slate-900">商戶名片</strong>。資料只供管理員審核，唔會公開。
            </p>
            <div className="mt-2.5 flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <select
                value={proofType}
                onChange={(e) => setProofType(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
              >
                {PROOF_TYPE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>

              {proofPath ? (
                <div className="flex flex-1 items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-1.5">
                  {proofPreviewUrl ? (
                    <img
                      src={proofPreviewUrl}
                      alt="已上載證明預覽"
                      className="h-10 w-12 rounded-lg object-cover ring-1 ring-black/10"
                    />
                  ) : null}
                  <span className="flex-1 text-xs font-black text-emerald-800">🔒 已加密上載證明（只供管理員審核）</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
                      setProofPath("");
                      setProofPreviewUrl("");
                    }}
                    className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-black text-rose-600 ring-1 ring-rose-200 hover:bg-rose-50"
                  >
                    重選
                  </button>
                </div>
              ) : (
                <label className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs font-black text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50/40">
                  <span>{uploadingProof ? "⏳ 上載中…" : "📷 選擇／拍攝證明相片（上限 5MB）"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingProof}
                    onChange={(e) => void handleUploadProof(e.target.files?.[0] ?? null)}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>

          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            placeholder={
              isDispute
                ? "補充說明（例如：你的職位、商業登記公司名、官方 IG / Facebook 連結，方便管理員盡快核實轉移）"
                : "補充說明（選填：官方 Facebook / IG 專頁或聯絡時段，方便管理員快速核實）"
            }
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
          />

          {feedback ? (
            <div
              className={[
                "rounded-xl px-3.5 py-2.5 text-xs font-bold leading-relaxed ring-1",
                feedback.tone === "success"
                  ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                  : "bg-red-50 text-red-700 ring-red-200",
              ].join(" ")}
            >
              {feedback.text}
            </div>
          ) : null}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting || uploadingProof}
              className={[
                "rounded-xl px-4 py-2 text-xs font-black text-white shadow-sm disabled:opacity-60",
                isDispute ? "bg-rose-600 hover:bg-rose-700" : "bg-emerald-600 hover:bg-emerald-700",
              ].join(" ")}
            >
              {submitting
                ? "提交中…"
                : isDispute
                  ? "提交奪回認領申訴"
                  : "提交免費認領申請"}
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
