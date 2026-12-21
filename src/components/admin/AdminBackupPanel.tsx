"use client";

import { useCallback, useEffect, useState } from "react";

import type { BackupStatusRecord, StoredBackupFile } from "@/lib/backup/platform-backup";

function formatBytesUi(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatHkt(iso: string | null | undefined): string {
  if (!iso) return "尚未執行";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  return new Intl.DateTimeFormat("zh-HK", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

export default function AdminBackupPanel() {
  const [status, setStatus] = useState<BackupStatusRecord | null>(null);
  const [files, setFiles] = useState<StoredBackupFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const loadInfo = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/backup", { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        status?: BackupStatusRecord | null;
        files?: StoredBackupFile[];
        error?: string;
      } | null;
      if (res.ok && json?.ok) {
        setStatus(json.status ?? null);
        setFiles(Array.isArray(json.files) ? json.files : []);
      } else if (json?.error) {
        setFeedback({ tone: "error", text: json.error });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInfo();
  }, [loadInfo]);

  const handleRunBackupNow = async () => {
    if (running) return;
    setRunning(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/backup", { method: "POST" });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        record?: BackupStatusRecord;
        status?: BackupStatusRecord | null;
        files?: StoredBackupFile[];
        error?: string;
      } | null;
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error || "匯出備份失敗，請稍後再試。");
      }
      setStatus(json.status ?? json.record ?? null);
      setFiles(Array.isArray(json.files) ? json.files : []);
      const rec = json.record;
      setFeedback({
        tone: "success",
        text: rec
          ? `✅ 備份完成！已打包 ${rec.dbTablesCount} 張資料表（${rec.dbTotalRows} 筆）＋ ${rec.storageFilesCount} 個相片／文件檔案（${formatBytesUi(rec.sizeBytes)}），並已通知管理員。`
          : "✅ 完整備份已完成並通知管理員！",
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "匯出備份失敗",
      });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="rounded-3xl border border-emerald-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-black text-emerald-800 ring-1 ring-emerald-200">
            <span>💾 平台定期備份與完整匯出</span>
            <span>·</span>
            <span>免升 Supabase Pro</span>
          </div>
          <h3 className="mt-2 text-lg font-black text-slate-900">
            每星期自動全站備份（資料庫所有表 ＋ 全部 Storage 相片／證明圖）
          </h3>
          <p className="mt-1 text-xs font-semibold leading-relaxed text-slate-600">
            系統逢<strong>每星期一凌晨 03:00（香港時間）</strong>自動匯出所有資料表（JSON）及全部 Storage 相片檔案（個案相、目擊相、指南相、商戶證明圖）打包成單一 `.zip`，存於私人備份空間（保留最近 6 份）並即時以 Telegram ＋ 電郵通知管理員。
          </p>
        </div>
        <button
          type="button"
          disabled={running}
          onClick={() => void handleRunBackupNow()}
          className="min-h-[44px] shrink-0 rounded-2xl bg-emerald-600 px-5 py-2.5 text-sm font-black text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
        >
          {running ? "⏳ 正在打包匯出（約 10–30 秒）…" : "💾 立即匯出完整備份"}
        </button>
      </div>

      {/* Last Backup Status Summary */}
      <div className="mt-4 grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-4">
        <div>
          <div className="text-[11px] font-bold text-slate-500">上次匯出時間</div>
          <div className="mt-1 text-sm font-black text-slate-900">
            {loading ? "讀取中…" : formatHkt(status?.lastBackupAt)}
          </div>
          {status ? (
            <div className="mt-0.5 text-[11px] font-semibold text-slate-500">
              {status.trigger === "weekly_cron" ? "🤖 每週自動排程" : "👤 手動匯出"}
            </div>
          ) : null}
        </div>
        <div>
          <div className="text-[11px] font-bold text-slate-500">資料庫匯出</div>
          <div className="mt-1 text-sm font-black text-slate-900">
            {status ? `${status.dbTablesCount} 張表 · ${status.dbTotalRows.toLocaleString("en-HK")} 筆` : "—"}
          </div>
        </div>
        <div>
          <div className="text-[11px] font-bold text-slate-500">相片／證明圖檔案</div>
          <div className="mt-1 text-sm font-black text-slate-900">
            {status ? `已打包 ${status.storageFilesCount} 個` : "—"}
          </div>
          {status && status.storageSkippedCount > 0 ? (
            <div className="mt-0.5 text-[11px] font-semibold text-amber-700">
              略過 {status.storageSkippedCount} 個（詳見 manifest）
            </div>
          ) : null}
        </div>
        <div>
          <div className="text-[11px] font-bold text-slate-500">最新備份大小</div>
          <div className="mt-1 text-sm font-black text-emerald-700">
            {status ? formatBytesUi(status.sizeBytes) : "—"}
          </div>
        </div>
      </div>

      {feedback ? (
        <div
          className={[
            "mt-3 rounded-2xl px-4 py-3 text-xs font-bold ring-1",
            feedback.tone === "success"
              ? "bg-emerald-50 text-emerald-900 ring-emerald-200"
              : "bg-red-50 text-red-700 ring-red-200",
          ].join(" ")}
        >
          {feedback.text}
        </div>
      ) : null}

      {/* Stored Backup Archive List */}
      <div className="mt-4">
        <div className="text-xs font-black text-slate-700">
          📦 可下載備份檔清單（私人空間加密保存，只限管理員下載）
        </div>
        {loading ? (
          <div className="mt-2 rounded-2xl bg-slate-50 p-4 text-center text-xs font-semibold text-slate-500">
            載入備份清單中…
          </div>
        ) : files.length === 0 ? (
          <div className="mt-2 rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs font-semibold text-slate-500">
            暫時未有備份檔案，你可以按右上角「💾 立即匯出完整備份」建立第一份完整備份！
          </div>
        ) : (
          <div className="mt-2 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
            {files.map((f) => (
              <div
                key={f.name}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-mono font-black text-slate-900">{f.name}</div>
                  <div className="mt-0.5 font-semibold text-slate-500">
                    {formatHkt(f.createdAt)} · {formatBytesUi(f.sizeBytes)}
                  </div>
                </div>
                <a
                  href={`/api/admin/backup?download=${encodeURIComponent(f.name)}`}
                  download={f.name}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-black text-white shadow-sm hover:bg-slate-800"
                >
                  ⬇️ 一鍵下載 (.zip)
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
