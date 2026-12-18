"use client";

import { useCallback, useEffect, useState } from "react";

type SubmissionRow = {
  id: string;
  submission_type: "correction" | "new_place" | "merchant_new_place";
  status: "pending" | "approved" | "resolved" | "rejected";
  user_id: string | null;
  place_id: string | null;
  place_name: string;
  category_id: string | null;
  category_name: string | null;
  district: string | null;
  address: string | null;
  opening_hours: string | null;
  phone: string | null;
  website_url: string | null;
  issue_type: string | null;
  details: string;
  contact_name: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  admin_note: string | null;
  created_place_id: string | null;
  created_at: string;
};

type AdminGuideSubmissionsPanelProps = {
  visible: boolean;
  showToast: (msg: string, tone?: "error" | "success") => void;
  onPlaceCreated?: () => Promise<void>;
  onlyMerchantNewStores?: boolean;
  excludeMerchantNewStores?: boolean;
};

const TYPE_BADGES: Record<SubmissionRow["submission_type"], { label: string; cls: string }> = {
  correction: { label: "🛠️ 資料更正回報", cls: "bg-amber-100 text-amber-900" },
  new_place: { label: "📍 會員推薦新地點", cls: "bg-emerald-100 text-emerald-900" },
  merchant_new_place: { label: "🏪 商戶申請開新店", cls: "bg-orange-100 text-orange-900" },
};

const STATUS_BADGES: Record<SubmissionRow["status"], { label: string; cls: string }> = {
  pending: { label: "⏳ 待處理", cls: "bg-amber-50 text-amber-800 ring-1 ring-amber-200" },
  approved: { label: "✅ 已批准入庫", cls: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200" },
  resolved: { label: "✅ 已跟進處理", cls: "bg-sky-50 text-sky-800 ring-1 ring-sky-200" },
  rejected: { label: "❌ 已退回", cls: "bg-rose-50 text-rose-700 ring-1 ring-rose-200" },
};

const ISSUE_LABELS: Record<string, string> = {
  temporarily_closed: "🚧 暫時關閉 / 裝修中",
  closed_permanently: "🚫 已結業 / 已搬遷",
  wrong_hours: "🕒 營業時間有誤",
  wrong_address: "📍 地址或座標有誤",
  wrong_info: "📝 電話 / 設施 / 介紹有誤",
  add_photo: "📸 補充相片",
  other: "💬 其他建議",
};

export default function AdminGuideSubmissionsPanel({
  visible,
  showToast,
  onPlaceCreated,
  onlyMerchantNewStores = false,
  excludeMerchantNewStores = false,
}: AdminGuideSubmissionsPanelProps) {
  const [items, setItems] = useState<SubmissionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [migrationPending, setMigrationPending] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | SubmissionRow["status"]>("pending");
  const [typeFilter, setTypeFilter] = useState<"all" | SubmissionRow["submission_type"]>("all");
  const [busyId, setBusyId] = useState("");

  const loadSubmissions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/guide-submissions", { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as {
        items?: SubmissionRow[];
        migrationPending?: boolean;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "讀取報料與更正清單失敗");
      setMigrationPending(Boolean(json.migrationPending));
      setItems(Array.isArray(json.items) ? json.items : []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "讀取失敗", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (visible) {
      void loadSubmissions();
    }
  }, [visible, loadSubmissions]);

  if (!visible) return null;

  const handleApproveCreatePlace = async (row: SubmissionRow) => {
    const confirmMsg =
      row.submission_type === "merchant_new_place" && row.user_id
        ? `確定批准「${row.place_name}」並自動建立至指南地點？（同時自動綁定商戶管理權）`
        : `確定批准「${row.place_name}」並自動建立至指南地點管理？（建立後可再到「指南地點管理」補座標及相片）`;
    if (!window.confirm(confirmMsg)) return;

    setBusyId(row.id);
    try {
      const res = await fetch("/api/admin/guide-submissions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: row.id, action: "approve_create_place" }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || "自動入庫失敗");
      showToast(`✅ 已將「${row.place_name}」正式入庫！可到「指南地點管理」微調座標或相片。`, "success");
      await loadSubmissions();
      await onPlaceCreated?.();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "操作失敗", "error");
    } finally {
      setBusyId("");
    }
  };

  const handleUpdateStatus = async (row: SubmissionRow, nextStatus: SubmissionRow["status"]) => {
    setBusyId(row.id);
    try {
      const res = await fetch("/api/admin/guide-submissions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: row.id, status: nextStatus }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || "更新狀態失敗");
      showToast("已更新狀態", "success");
      await loadSubmissions();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "更新失敗", "error");
    } finally {
      setBusyId("");
    }
  };

  const handleDelete = async (row: SubmissionRow) => {
    if (!window.confirm(`確定永久刪除「${row.place_name}」嘅報料紀錄？`)) return;
    setBusyId(row.id);
    try {
      const res = await fetch(`/api/admin/guide-submissions?id=${encodeURIComponent(row.id)}`, {
        method: "DELETE",
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || "刪除失敗");
      showToast("已刪除紀錄", "success");
      await loadSubmissions();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "刪除失敗", "error");
    } finally {
      setBusyId("");
    }
  };

  const scopedItems = items.filter((item) => {
    if (onlyMerchantNewStores) return item.submission_type === "merchant_new_place";
    if (excludeMerchantNewStores) return item.submission_type !== "merchant_new_place";
    return true;
  });
  const pendingCount = scopedItems.filter((i) => i.status === "pending").length;
  const visibleItems = scopedItems.filter((item) => {
    if (statusFilter !== "all" && item.status !== statusFilter) return false;
    if (!onlyMerchantNewStores && typeFilter !== "all" && item.submission_type !== typeFilter) return false;
    return true;
  });

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h2 className="text-lg font-black text-slate-900">
            {onlyMerchantNewStores
              ? "🏪 新商戶入駐申請（新店上架）"
              : "📬 市民地點報料與資料更正"}
            {pendingCount > 0 ? (
              <span className="ml-2 rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-black text-white">
                {pendingCount} 筆待處理
              </span>
            ) : null}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            {onlyMerchantNewStores
              ? "專門審批商戶申請免費上架嘅全新店舖；按「一鍵批准並入庫」會即時建立地點、綁定商戶管理權並寄出批核電郵。"
              : "集中審核會員回報嘅資料更正及推薦新地點（新商戶入駐申請已集中至「🏪 商戶入駐・認領與轉手」分頁）。"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadSubmissions()}
          disabled={loading}
          className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          {loading ? "讀取中…" : "重新整理"}
        </button>
      </div>

      {migrationPending && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-950">
          尚未建立 <code>guide_submissions</code> 資料表。請先到 Supabase SQL Editor 執行{" "}
          <code>supabase/migrations/054_guide_submissions_and_corrections.sql</code>，之後再按「重新整理」。
        </div>
      )}

      {/* 篩選列 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["pending", `待處理 (${pendingCount})`],
              ["all", `全部 (${scopedItems.length})`],
              ["approved", "已批准入庫"],
              ["resolved", "已跟進處理"],
              ["rejected", "未通過"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setStatusFilter(val)}
              className={[
                "rounded-full px-3.5 py-1.5 text-xs font-bold transition",
                statusFilter === val
                  ? "bg-slate-900 text-white"
                  : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50",
              ].join(" ")}
            >
              {label}
            </button>
          ))}
        </div>

        {!onlyMerchantNewStores ? (
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["all", "全部類型"],
              ["correction", "🛠️ 資料更正"],
              ["new_place", "📍 會員推薦"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setTypeFilter(val)}
              className={[
                "rounded-full px-3 py-1.5 text-xs font-bold transition",
                typeFilter === val
                  ? "bg-emerald-600 text-white"
                  : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50",
              ].join(" ")}
            >
              {label}
            </button>
          ))}
        </div>
        ) : null}
      </div>

      {/* 清單 */}
      <div className="space-y-3">
        {loading ? (
          <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            載入中…
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            目前沒有符合條件嘅報料或更正申請。
          </div>
        ) : (
          visibleItems.map((row) => {
            const typeMeta = TYPE_BADGES[row.submission_type];
            const statusMeta = STATUS_BADGES[row.status];
            const isBusy = busyId === row.id;
            const isNewPlace =
              row.submission_type === "new_place" || row.submission_type === "merchant_new_place";

            return (
              <div
                key={row.id}
                className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="w-full min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-black ${typeMeta.cls}`}>
                        {typeMeta.label}
                      </span>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${statusMeta.cls}`}>
                        {statusMeta.label}
                      </span>
                      {row.issue_type && ISSUE_LABELS[row.issue_type] ? (
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                          {ISSUE_LABELS[row.issue_type]}
                        </span>
                      ) : null}
                      <span className="text-xs text-slate-400">
                        {new Date(row.created_at).toLocaleString("zh-HK")}
                      </span>
                    </div>

                    <div className="text-base font-black text-slate-900">
                      {row.place_name}
                      {row.category_name ? (
                        <span className="ml-2 text-xs font-bold text-slate-500">
                          （{row.category_name}
                          {row.district ? ` · ${row.district}` : ""}）
                        </span>
                      ) : null}
                    </div>

                    {isNewPlace && (
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-slate-600">
                        {row.address && <span>📍 {row.address}</span>}
                        {row.opening_hours && <span>🕒 {row.opening_hours}</span>}
                        {row.phone && <span>📞 {row.phone}</span>}
                        {row.website_url && (
                          <a
                            href={row.website_url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-sky-700 underline"
                          >
                            🌐 網站 / 專頁 ↗
                          </a>
                        )}
                      </div>
                    )}

                    <div className="rounded-2xl bg-slate-50 p-3 text-sm font-medium leading-relaxed text-slate-800">
                      {row.details}
                    </div>

                    {(row.contact_name || row.contact_phone || row.contact_email || row.user_id) && (
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                        <span className="font-bold text-slate-600">提交者聯絡：</span>
                        {row.contact_name && <span>{row.contact_name}</span>}
                        {row.contact_phone && <span>📞 {row.contact_phone}</span>}
                        {row.contact_email && <span>✉️ {row.contact_email}</span>}
                        {row.user_id && (
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-bold text-emerald-700">
                            已登入會員（批核商戶新店可自動綁定）
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {row.status === "pending" && isNewPlace && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleApproveCreatePlace(row)}
                        className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-black text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                      >
                        ✅ 一鍵批准並入庫
                      </button>
                    )}
                    {row.status === "pending" && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleUpdateStatus(row, "resolved")}
                        className="rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-black text-white shadow-sm hover:bg-sky-700 disabled:opacity-50"
                      >
                        ✓ 標記已處理
                      </button>
                    )}
                    {row.status === "pending" && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleUpdateStatus(row, "rejected")}
                        className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                      >
                        退回
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDelete(row)}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                    >
                      刪除
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
