"use client";

import { useState } from "react";

type Props = {
  open: boolean;
  adoptionId: string | null;
  petName: string;
  initialType?: "adopt" | "foster";
  onClose: () => void;
  onSuccess?: (msg: string) => void;
};

export default function AdoptionApplicationModal({
  open,
  adoptionId,
  petName,
  initialType = "adopt",
  onClose,
  onSuccess,
}: Props) {
  const [appType, setAppType] = useState<"adopt" | "foster">(initialType);
  const [realName, setRealName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [housingType, setHousingType] = useState("");
  const [petExperience, setPetExperience] = useState("");
  const [fosterDuration, setFosterDuration] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/adoptions/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adoption_id: adoptionId,
          application_type: appType,
          real_name: realName,
          phone,
          email,
          address,
          housing_type: housingType,
          pet_experience: petExperience,
          foster_duration: appType === "foster" ? fosterDuration : "",
          message,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || "遞交申請失敗，請稍後再試");
      }
      setRealName("");
      setPhone("");
      setEmail("");
      setAddress("");
      setHousingType("");
      setPetExperience("");
      setFosterDuration("");
      setMessage("");
      onSuccess?.(
        `✅ 已成功向領養機構遞交「${petName}」嘅${appType === "foster" ? "暫托配對" : "領養"}申請表！機構將親自審核並聯絡你（平台不會自動批核）。`,
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "遞交失敗");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-[90svh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-black text-slate-900">
              {appType === "foster" ? "🤝 申請暫托配對" : "📝 遞交領養申請表"} — {petName}
            </h3>
            <p className="mt-1 text-xs font-semibold text-slate-500">
              所有資料僅供負責領養機構／義工審核，絕不公開；批核權完全歸屬機構，平台不會自動通過。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-black text-slate-600 hover:bg-slate-200"
          >
            ✕
          </button>
        </div>

        {/* Toggle Adopt vs Foster */}
        <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setAppType("adopt")}
            className={[
              "rounded-xl py-2 text-xs font-black transition",
              appType === "adopt" ? "bg-rose-600 text-white shadow-sm" : "text-slate-700",
            ].join(" ")}
          >
            ❤️ 正式領養申請
          </button>
          <button
            type="button"
            onClick={() => setAppType("foster")}
            className={[
              "rounded-xl py-2 text-xs font-black transition",
              appType === "foster" ? "bg-sky-600 text-white shadow-sm" : "text-slate-700",
            ].join(" ")}
          >
            🤝 申請暫托配對
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-black text-slate-700">真實姓名（實名）*</label>
              <input
                required
                value={realName}
                onChange={(e) => setRealName(e.target.value)}
                placeholder="請填寫身份證真實姓名"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-black text-slate-700">聯絡電話 / WhatsApp *</label>
              <input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="例如：9123 4567"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-black text-slate-700">電郵（選填，用於接收機構批核通知）</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
            />
          </div>

          <div>
            <label className="block text-xs font-black text-slate-700">詳細居住地址（只供機構審核）*</label>
            <input
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="例如：九龍將軍澳 XX 屋苑 X 座 XX 室"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-black text-slate-700">居住類型／窗網情況</label>
              <input
                value={housingType}
                onChange={(e) => setHousingType(e.target.value)}
                placeholder="例如：自置私樓、願意裝全屋窗網"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              />
            </div>
            {appType === "foster" ? (
              <div>
                <label className="block text-xs font-black text-slate-700">可配合暫托時長</label>
                <input
                  value={fosterDuration}
                  onChange={(e) => setFosterDuration(e.target.value)}
                  placeholder="例如：1–3 個月／直至尋獲新家"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                />
              </div>
            ) : null}
          </div>

          <div>
            <label className="block text-xs font-black text-slate-700">養寵經驗 *</label>
            <textarea
              required
              rows={3}
              value={petExperience}
              onChange={(e) => setPetExperience(e.target.value)}
              placeholder="請簡述現時家中寵物、過往照顧經驗（新手亦可如實說明，讓機構安排合適配對）"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
            />
          </div>

          <div>
            <label className="block text-xs font-black text-slate-700">補充說明（選填）</label>
            <textarea
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="例如：平日上班時間、同住家人共識等"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
            />
          </div>

          {error ? (
            <div className="rounded-xl bg-red-50 px-3 py-2 text-xs font-bold text-red-700 ring-1 ring-red-200">
              {error}
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-black text-slate-700 hover:bg-slate-200"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-rose-600 px-5 py-2.5 text-xs font-black text-white shadow-sm hover:bg-rose-700 disabled:opacity-60"
            >
              {submitting ? "遞交中…" : "遞交申請給領養機構審核"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
