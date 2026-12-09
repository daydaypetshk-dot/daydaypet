"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { DISTRICTS_HK } from "@/lib/pets/district";
import { PET_SERVICE_CATEGORIES } from "@/lib/services/constants";

export type GuideSubmissionMode = "correction" | "new_place" | "merchant_new_place";

export type GuideCategoryLite = {
  id: string;
  name: string;
  icon?: string | null;
};

type GuideSubmissionModalProps = {
  open: boolean;
  onClose: () => void;
  initialMode?: GuideSubmissionMode;
  placeId?: string;
  placeName?: string;
  categories?: GuideCategoryLite[];
  defaultCategoryValue?: string;
  onSubmitted?: (message: string) => void;
};

const ISSUE_OPTIONS = [
  { value: "temporarily_closed", label: "🚧 暫時關閉 / 裝修工程中" },
  { value: "closed_permanently", label: "🚫 已結業 / 已搬遷" },
  { value: "wrong_hours", label: "🕒 營業時間有誤" },
  { value: "wrong_address", label: "📍 地址或地圖座標有誤" },
  { value: "wrong_info", label: "📝 電話 / 設施 / 介紹有誤" },
  { value: "other", label: "💬 其他補充建議" },
];

export default function GuideSubmissionModal({
  open,
  onClose,
  initialMode = "new_place",
  placeId,
  placeName: initialPlaceName = "",
  categories: passedCategories,
  defaultCategoryValue,
  onSubmitted,
}: GuideSubmissionModalProps) {
  const [mode, setMode] = useState<GuideSubmissionMode>(initialMode);
  const [categories, setCategories] = useState<GuideCategoryLite[]>(passedCategories ?? []);

  const [placeName, setPlaceName] = useState(initialPlaceName);
  const [categoryId, setCategoryId] = useState("");
  const [district, setDistrict] = useState<string>(DISTRICTS_HK[0] || "中西區");
  const [address, setAddress] = useState("");
  const [openingHours, setOpeningHours] = useState("");
  const [phone, setPhone] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [issueType, setIssueType] = useState("temporarily_closed");
  const [details, setDetails] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setPlaceName(initialPlaceName);
    setErrorMsg(null);
    setDoneMsg(null);
    if (defaultCategoryValue) {
      setCategoryId(defaultCategoryValue);
    }
    if (passedCategories && passedCategories.length > 0) {
      setCategories(passedCategories);
      if (!defaultCategoryValue && !categoryId) setCategoryId(passedCategories[0].id);
    } else if (categories.length === 0) {
      fetch("/api/guide-categories", { cache: "no-store" })
        .then((r) => r.json())
        .then((json: { items?: GuideCategoryLite[]; categories?: GuideCategoryLite[] }) => {
          const list = Array.isArray(json.items)
            ? json.items
            : Array.isArray(json.categories)
              ? json.categories
              : [];
          setCategories(list);
          if (!defaultCategoryValue && list.length > 0) setCategoryId((prev) => prev || list[0].id);
        })
        .catch(() => {
          // ignore
        });
    }
  }, [open, initialMode, initialPlaceName, passedCategories, defaultCategoryValue]);

  if (!open || typeof document === "undefined") return null;

  const isCorrection = mode === "correction";
  const isMerchantNew = mode === "merchant_new_place";
  const isNonLocationService = categoryId.startsWith("service:");
  const selectedServiceCat = isNonLocationService
    ? PET_SERVICE_CATEGORIES.find((c) => `service:${c.key}` === categoryId)
    : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);

    if (!placeName.trim()) {
      setErrorMsg("請填寫地點或店舖名稱。");
      return;
    }
    if (!isCorrection && !isNonLocationService && !address.trim()) {
      setErrorMsg("請填寫詳細地址，方便管理員核實同落針。");
      return;
    }
    if (details.trim().length < 4) {
      setErrorMsg(
        isCorrection
          ? "請簡單說明邊度有錯或最新情況（至少 4 個字）。"
          : "請簡單介紹呢個地點或服務特色（至少 4 個字）。",
      );
      return;
    }
    if (isMerchantNew && !contactPhone.trim() && !contactEmail.trim()) {
      setErrorMsg("商戶申請上架請至少留低聯絡電話／WhatsApp 或電郵方便核實。");
      return;
    }

    setSubmitting(true);
    try {
      const selectedCat = categories.find((c) => c.id === categoryId);
      const res = await fetch("/api/guide-submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          submission_type: mode,
          place_id: isCorrection ? placeId || null : null,
          place_name: placeName.trim(),
          category_id: isCorrection || isNonLocationService ? null : categoryId || null,
          category_name: isCorrection
            ? null
            : selectedServiceCat
              ? `服務｜${selectedServiceCat.label}`
              : selectedCat?.name || null,
          district: isCorrection ? null : isNonLocationService ? "全港適用" : district,
          address: isCorrection ? null : address.trim() || (isNonLocationService ? "全港適用" : null),
          opening_hours: isCorrection ? null : openingHours.trim() || null,
          phone: isCorrection ? null : phone.trim() || null,
          website_url: isCorrection ? null : websiteUrl.trim() || null,
          issue_type: isCorrection ? issueType : null,
          details: details.trim(),
          contact_name: contactName.trim() || null,
          contact_phone: contactPhone.trim() || null,
          contact_email: contactEmail.trim() || null,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || "提交失敗，請稍後再試");
      }

      const successText = isCorrection
        ? "✅ 已收到你嘅資料更正回報！管理員核實後會盡快更新，多謝你幫手令日日寵更準確！"
        : isMerchantNew
          ? "✅ 已收到你嘅新店上架申請！管理員核實批核後會正式上架並綁定至你嘅商戶帳號。"
          : "✅ 多謝報料！管理員核實位置同資料後會盡快加入香港寵物指南！";

      setDoneMsg(successText);
      setDetails("");
      setAddress("");
      setOpeningHours("");
      setPhone("");
      setWebsiteUrl("");
      onSubmitted?.(successText);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "提交失敗，請稍後再試");
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-5 text-slate-900 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-slate-900 sm:text-xl">
              {isCorrection
                ? "🛠️ 回報資料有誤 / 建議更正"
                : isMerchantNew
                  ? "🏪 商戶申請免費上架新店"
                  : "📍 會員報料・建議新增地點"}
            </h2>
            <p className="mt-1 text-xs font-medium text-slate-500">
              所有提交會經管理員核實後更新，確保全港毛孩家長睇到最準確資訊。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            aria-label="關閉"
          >
            ✕
          </button>
        </div>

        {/* If not locked to a specific place correction, let user toggle between Member Recommend & Merchant New Store */}
        {!placeId && (
          <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setMode("new_place")}
              className={[
                "rounded-xl px-3 py-2 text-xs font-black transition",
                mode === "new_place"
                  ? "bg-white text-emerald-700 shadow-sm"
                  : "text-slate-600 hover:text-slate-900",
              ].join(" ")}
            >
              🐾 熱心會員推薦新地點
            </button>
            <button
              type="button"
              onClick={() => setMode("merchant_new_place")}
              className={[
                "rounded-xl px-3 py-2 text-xs font-black transition",
                mode === "merchant_new_place"
                  ? "bg-white text-orange-600 shadow-sm"
                  : "text-slate-600 hover:text-slate-900",
              ].join(" ")}
            >
              🏪 商戶本人申請上架新店
            </button>
          </div>
        )}

        {doneMsg ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold leading-relaxed text-emerald-900">
              {doneMsg}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-2xl bg-slate-900 px-5 py-2.5 text-xs font-black text-white hover:bg-slate-800"
              >
                完成並關閉
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            {isCorrection ? (
              <>
                <div className="rounded-2xl bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-700">
                  回報地點：<span className="font-black text-slate-900">{placeName}</span>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-black text-slate-700">問題類型 *</label>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {ISSUE_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setIssueType(opt.value)}
                        className={[
                          "rounded-xl border px-3 py-2 text-left text-xs font-bold transition",
                          issueType === opt.value
                            ? "border-amber-500 bg-amber-50 text-amber-950 ring-1 ring-amber-400"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                        ].join(" ")}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-black text-slate-700">
                    更正內容／最新情況說明 *
                  </label>
                  <textarea
                    rows={3}
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    placeholder="例如：公園正進行維修暫停開放至 2027 年 1 月；或新營業時間改為 11:00 - 21:00..."
                    className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
              </>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-black text-slate-700">分類 *</label>
                    <select
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                      className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold"
                    >
                      <optgroup label="📍 實體門市／地圖地點">
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.icon ? `${c.icon} ` : ""}
                            {c.name}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="🚗 保險・Call車・上門">
                        {PET_SERVICE_CATEGORIES.map((s) => (
                          <option key={s.key} value={`service:${s.key}`}>
                            {s.icon} {s.label}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-black text-slate-700">
                      {isNonLocationService ? "主要服務地區" : "地區 *"}
                    </label>
                    <select
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold"
                    >
                      {isNonLocationService && <option value="全港適用">全港適用</option>}
                      {DISTRICTS_HK.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-black text-slate-700">
                    {isNonLocationService
                      ? "服務商／服務名稱 *"
                      : isMerchantNew
                        ? "店舖／診所名稱 *"
                        : "地點／店舖名稱 *"}
                  </label>
                  <input
                    type="text"
                    value={placeName}
                    onChange={(e) => setPlaceName(e.target.value)}
                    placeholder={
                      isNonLocationService
                        ? "例如：毛孩專車 Pet Taxi / XX 寵物保險 / 上門餵貓保姆"
                        : "例如：毛孩友善咖啡室 / 青敬路花園"
                    }
                    className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-black text-slate-700">
                    {isNonLocationService ? "服務範圍（選填，預設「全港適用」）" : "詳細地址 *"}
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder={
                      isNonLocationService
                        ? "例如：全港適用 / 港島、九龍、新界（可機場接送）"
                        : "例如：九龍旺角彌敦道 XX 號地下"
                    }
                    className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-black text-slate-700">
                      {isNonLocationService ? "收費參考／服務時間（選填）" : "營業時間（選填）"}
                    </label>
                    <input
                      type="text"
                      value={openingHours}
                      onChange={(e) => setOpeningHours(e.target.value)}
                      placeholder={
                        isNonLocationService ? "例如：單程 HK$180 起 / 24 小時預約" : "例如：11:00 - 21:00"
                      }
                      className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-black text-slate-700">店舖電話 / WhatsApp（選填）</label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="例如：2345 6789"
                      className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-black text-slate-700">官網 / IG / Facebook 連結（選填）</label>
                  <input
                    type="text"
                    value={websiteUrl}
                    onChange={(e) => setWebsiteUrl(e.target.value)}
                    placeholder="https://instagram.com/..."
                    className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-black text-slate-700">
                    {isMerchantNew ? "服務特色／商戶簡介 *" : "推薦原因／設施補充 *"}
                  </label>
                  <textarea
                    rows={3}
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    placeholder={
                      isMerchantNew
                        ? "簡單介紹你嘅服務項目、專科、寵物友善安排或優惠..."
                        : "例如：有草地同飲水機、狗狗可入室內冷氣區、有免費泊車..."
                    }
                    className="w-full rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
              </>
            )}

            {/* Contact info (required for merchant new place, optional for member) */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="text-xs font-black text-slate-700">
                {isMerchantNew
                  ? "商戶聯絡資料（核實及批核後綁定管理權用，不會公開顯示）*"
                  : "你的聯絡方式（選填・方便管理員跟進核實，不會公開）"}
              </div>
              <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <input
                  type="text"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="稱呼"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="電話 / WhatsApp"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="電郵"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
              </div>
              {isMerchantNew && (
                <p className="mt-2 text-[11px] font-semibold text-amber-800">
                  💡 提示：如你已登入日日寵帳號，管理員批核後系統會**自動將新店綁定到你嘅商戶中心**，即刻可自行管理相片、優惠及網店！
                </p>
              )}
            </div>

            {errorMsg && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700">
                {errorMsg}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-2xl bg-slate-100 px-4 py-2.5 text-xs font-black text-slate-700 hover:bg-slate-200"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={submitting}
                className={[
                  "rounded-2xl px-5 py-2.5 text-xs font-black text-white shadow-sm transition disabled:opacity-60",
                  isCorrection
                    ? "bg-amber-600 hover:bg-amber-700"
                    : isMerchantNew
                      ? "bg-orange-500 hover:bg-orange-600"
                      : "bg-emerald-600 hover:bg-emerald-700",
                ].join(" ")}
              >
                {submitting
                  ? "提交中…"
                  : isCorrection
                    ? "送出資料更正"
                    : isMerchantNew
                      ? "提交免費上架申請"
                      : "送出新地點報料"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
