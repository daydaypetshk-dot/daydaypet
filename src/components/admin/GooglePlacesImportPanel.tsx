"use client";

import { useMemo, useState } from "react";

type CategoryOption = {
  id: string;
  name: string;
  icon: string;
};

type SubcategoryOption = {
  id: string;
  category_id: string;
  name: string;
};

type ImportResult = {
  imported: number;
  validPlaces: number;
  candidates: number;
  district: string;
  keyword: string;
  query: string;
  mode: string;
  failures: Array<Record<string, unknown>>;
  languageWarnings: Array<Record<string, unknown>>;
};

type GooglePlacesImportPanelProps = {
  visible: boolean;
  districts: readonly string[];
  categories: CategoryOption[];
  subcategories: SubcategoryOption[];
  onImported: () => Promise<void>;
  onJumpToReview: () => Promise<void>;
  showToast: (msg: string, tone?: "error" | "success") => void;
};

const KEYWORD_PRESETS: Array<{ label: string; value: string }> = [
  { label: "獸醫診所", value: "獸醫診所" },
  { label: "24小時急診獸醫", value: "24小時急診獸醫" },
  { label: "動物醫院", value: "動物醫院" },
  { label: "貓科專科診所", value: "貓科專科診所" },
  { label: "寵物用品店", value: "寵物用品店" },
  { label: "寵物美容", value: "寵物美容" },
  { label: "寵物友善餐廳 / Cafe", value: "寵物友善餐廳" },
  { label: "寵物善終 / 殯儀", value: "寵物善終" },
  { label: "寵物訓練", value: "寵物訓練" },
  { label: "寵物酒店 / 暫托", value: "寵物酒店" },
  { label: "寵物攝影 / 寵物影樓", value: "寵物攝影" },
  { label: "寵物領養中心 / 動保機構", value: "動物領養中心" },
  { label: "自訂關鍵字", value: "__custom__" },
];

/**
 * Admin panel using official Google Places API (New) to import Hong Kong pet places into staged_places.
 */
export default function GooglePlacesImportPanel({
  visible,
  districts,
  categories,
  subcategories,
  onImported,
  onJumpToReview,
  showToast,
}: GooglePlacesImportPanelProps) {
  const [district, setDistrict] = useState<string>(districts[0] || "油尖旺區");
  const [categoryId, setCategoryId] = useState<string>("");
  const [subcategoryId, setSubcategoryId] = useState<string>("");
  const [keyword, setKeyword] = useState<string>("獸醫診所");
  const [customKeyword, setCustomKeyword] = useState<string>("");
  const [limit, setLimit] = useState<number>(10);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  const effectiveCategoryId = useMemo(() => {
    if (categoryId && categories.some((c) => c.id === categoryId)) return categoryId;
    return categories[0]?.id ?? "";
  }, [categories, categoryId]);

  const availableSubcategories = useMemo(
    () => subcategories.filter((sub) => sub.category_id === effectiveCategoryId),
    [effectiveCategoryId, subcategories],
  );

  const effectiveSubcategoryId = useMemo(() => {
    if (subcategoryId && availableSubcategories.some((s) => s.id === subcategoryId)) return subcategoryId;
    return availableSubcategories[0]?.id ?? "";
  }, [availableSubcategories, subcategoryId]);

  const handleRun = async () => {
    if (running) return;
    const effectiveKeyword = keyword === "__custom__" ? customKeyword.trim() : keyword.trim();
    if (!effectiveKeyword) {
      showToast("請輸入搜尋關鍵字。");
      return;
    }

    setRunning(true);
    setResult(null);
    try {
      const res = await fetch("/api/admin/run-vet-scraper", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          district,
          keyword: effectiveKeyword,
          category_id: effectiveCategoryId || undefined,
          subcategory_id: effectiveSubcategoryId || undefined,
          limit,
        }),
      });
      const json = (await res.json().catch(() => null)) as (ImportResult & { ok?: boolean; error?: string }) | null;
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || "Google Places API 匯入失敗");
      }
      setResult(json);
      await onImported();
      showToast(`✅ 已從官方 Google Places API 匯入 ${json.imported} 筆資料至待審核列表`, "success");
    } catch (error) {
      showToast(error instanceof Error && error.message ? error.message : "Google Places API 匯入失敗");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div
      className={[
        visible ? "" : "hidden",
        "mb-4 rounded-3xl bg-white p-4 md:p-6 shadow-xl ring-1 ring-black/5",
      ].join(" ")}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-base font-black text-slate-900">🌐 官方 Google Places API 批量匯入</div>
          <div className="mt-1 text-xs font-semibold text-slate-500">
            以官方 Places API (New) `zh-HK` 抓取香港 18 區各類寵物地點（含精準座標、電話、營業時間、評分、24小時急診標記），自動寫入 `staged_places` 供審核
          </div>
        </div>
        <button
          type="button"
          onClick={() => setResult(null)}
          disabled={running || !result}
          className={[
            "rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-900",
            running || !result ? "opacity-50" : "hover:bg-slate-200",
          ].join(" ")}
        >
          清除結果
        </button>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 xl:grid-cols-2">
        <label className="block">
          <div className="text-xs font-bold text-slate-600">目標大分類</div>
          <select
            value={effectiveCategoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setSubcategoryId("");
            }}
            disabled={running}
            className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
          >
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.icon} {cat.name}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <div className="text-xs font-bold text-slate-600">目標子分類</div>
          <select
            value={effectiveSubcategoryId}
            onChange={(e) => setSubcategoryId(e.target.value)}
            disabled={running || availableSubcategories.length === 0}
            className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
          >
            {availableSubcategories.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.name}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <div className="text-xs font-bold text-slate-600">地區選擇（香港 18 區）</div>
          <select
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            disabled={running}
            className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
          >
            {districts.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <div className="text-xs font-bold text-slate-600">搜尋關鍵字</div>
          <select
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            disabled={running}
            className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
          >
            {KEYWORD_PRESETS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        {keyword === "__custom__" ? (
          <label className="block xl:col-span-2">
            <div className="text-xs font-bold text-slate-600">自訂搜尋關鍵字</div>
            <input
              value={customKeyword}
              onChange={(e) => setCustomKeyword(e.target.value)}
              disabled={running}
              placeholder="例如：珍禽異獸獸醫 / 貓酒店 / 狗泳池"
              className="mt-2 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900"
            />
          </label>
        ) : null}

        <div className="xl:col-span-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="text-sm font-black text-slate-900">
              {running ? "正在呼叫 Google Places API…" : "每次抓取上限："}
            </div>
            <select
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
              disabled={running}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-black text-slate-900"
            >
              <option value={5}>5 筆</option>
              <option value={10}>10 筆</option>
              <option value={20}>20 筆</option>
            </select>
          </div>
          <button
            type="button"
            onClick={() => void handleRun()}
            disabled={running}
            className={[
              "rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-black text-white shadow-sm",
              running ? "opacity-70" : "hover:bg-emerald-700",
            ].join(" ")}
          >
            {running ? "匯入中…" : "🚀 開始官方 API 匯入"}
          </button>
        </div>
      </div>

      {result ? (
        <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <div className="text-base font-black text-emerald-900">
            已新增／更新 {result.imported} 筆數據至 staged_places（查詢：{result.query}）
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm font-semibold text-emerald-800">
            <span>API 回傳：{result.candidates} 筆</span>
            <span>通過香港地址驗證：{result.validPlaces} 筆</span>
            <span>略過（已停業／非香港）：{result.failures.length} 筆</span>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void onJumpToReview()}
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-black text-white hover:bg-slate-800"
            >
              跳轉到審核列表
            </button>
          </div>
          {result.languageWarnings.length > 0 ? (
            <div className="mt-3 rounded-2xl bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
              提示：有 {result.languageWarnings.length} 筆結果名稱不含中文字，建議審核時確認中文名稱。
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
