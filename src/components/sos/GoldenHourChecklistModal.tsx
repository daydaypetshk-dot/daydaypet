"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import {
  getGoldenHourConfig,
  getGoldenHourStepText,
  GOLDEN_HOUR_SPECIES_LIST,
  type GoldenHourReportStatus,
  type GoldenHourSpecies,
} from "@/lib/sos/golden-hour-data";

type GoldenHourChecklistModalProps = {
  open: boolean;
  mode?: "report_success" | "standalone";
  onClose: () => void;
  onGoToGuideVets?: () => void;
};

export default function GoldenHourChecklistModal({
  open,
  mode = "report_success",
  onClose,
  onGoToGuideVets,
}: GoldenHourChecklistModalProps) {
  // Item 2: Do NOT pre-select a species; show checklist only after user chooses
  const [species, setSpecies] = useState<GoldenHourSpecies | null>(null);
  // Item 11: Explicit reported vs unreported toggle (defaults based on entry mode)
  const [reportStatus, setReportStatus] = useState<GoldenHourReportStatus>(
    mode === "report_success" ? "reported" : "unreported",
  );
  // Item 3: Store checked state keyed by `${species}:${step.id}` so progress never leaks across species
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setReportStatus(mode === "report_success" ? "reported" : "unreported");
    }
  }, [open, mode]);

  if (!open || typeof document === "undefined") return null;

  const isReported = reportStatus === "reported";
  const config = species ? getGoldenHourConfig(species) : null;

  const allSteps = config ? [...config.firstHour, ...config.first24Hours] : [];
  const doneCount =
    species && config
      ? allSteps.filter((s) => Boolean(checked[`${species}:${s.id}`])).length
      : 0;

  const toggle = (stepId: string) => {
    if (!species) return;
    const key = `${species}:${stepId}`;
    setChecked((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleCopyChecklist = async () => {
    if (!config) return;
    const statusLabel = isReported ? "已報案" : "未報案";
    const lines = [
      `⏱️【日日寵｜走失黃金時間行動清單（${config.icon} ${config.label} · ${statusLabel}）】`,
      "",
      "🚨 頭 1 小時（立即行動）：",
      ...config.firstHour.map((s) => {
        const text = getGoldenHourStepText(s, reportStatus);
        return `☐ ${text.title} — ${text.detail}`;
      }),
      "",
      "🌙 頭 24 小時（擴大搜索與報備）：",
      ...config.first24Hours.map((s) => {
        const text = getGoldenHourStepText(s, reportStatus);
        return `☐ ${text.title} — ${text.detail}`;
      }),
      "",
      "🗺️ 完整清單：https://www.daydaypethk.com/golden-hours",
    ].join("\n");
    try {
      await navigator.clipboard.writeText(lines);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm sm:p-5"
      onClick={onClose}
    >
      <div
        className="relative z-[10000] max-h-[90svh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl ring-1 ring-black/10 sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-100 via-rose-100 to-emerald-100 text-2xl shadow-sm">
              {isReported ? "🐾" : "⏱️"}
            </div>
            <div className="min-w-0">
              <div className="text-lg font-black text-slate-900 sm:text-xl">
                {isReported ? "報料成功！已進入審核階段" : "⏱️ 走失黃金時間行動清單"}
              </div>
              <p className="mt-1 text-xs font-semibold leading-relaxed text-slate-600 sm:text-sm">
                {isReported
                  ? "管理員將於短時間內審核上架並以電郵通知你。請先揀選毛孩物種，查看對應行動清單："
                  : "毋須報案即可隨時查閱。請先揀選毛孩物種，顯示對應嘅頭 1 小時及頭 24 小時行動清單："}
              </p>
            </div>
          </div>
          {/* Item 12: Fixed non-wrapping close button on mobile */}
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 whitespace-nowrap rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-black text-slate-700 hover:bg-slate-200"
          >
            關閉
          </button>
        </div>

        {/* 8-Species Selector */}
        <div className="mt-4 flex flex-wrap gap-1.5">
          {GOLDEN_HOUR_SPECIES_LIST.map((sp) => (
            <button
              key={sp.key}
              type="button"
              onClick={() => {
                setSpecies(sp.key);
                setCopied(false);
              }}
              className={[
                "rounded-full px-3.5 py-1.5 text-xs font-black transition sm:text-sm",
                species === sp.key
                  ? "bg-slate-900 text-white shadow-sm"
                  : "bg-slate-100 text-slate-800 hover:bg-slate-200",
              ].join(" ")}
            >
              {sp.icon} {sp.label}
            </button>
          ))}
        </div>

        {/* Reported vs Unreported Toggle */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5 rounded-2xl bg-slate-50 p-2.5 ring-1 ring-slate-200/80">
          <span className="px-1 text-xs font-black text-slate-700">報案狀態：</span>
          <button
            type="button"
            onClick={() => setReportStatus("unreported")}
            className={[
              "rounded-xl px-3 py-1.5 text-xs font-black transition",
              !isReported
                ? "bg-red-600 text-white shadow-sm"
                : "bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-slate-100",
            ].join(" ")}
          >
            📝 未報案（先填報料表）
          </button>
          <button
            type="button"
            onClick={() => setReportStatus("reported")}
            className={[
              "rounded-xl px-3 py-1.5 text-xs font-black transition",
              isReported
                ? "bg-emerald-600 text-white shadow-sm"
                : "bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-slate-100",
            ].join(" ")}
          >
            ✅ 已報案（已有個案連結）
          </button>
        </div>

        {/* Status-specific Guidance Box */}
        <div
          className={[
            "mt-3 rounded-2xl border p-3 text-left",
            !isReported
              ? "border-rose-200 bg-rose-50/80 text-rose-950"
              : "border-emerald-200 bg-emerald-50/80 text-emerald-950",
          ].join(" ")}
        >
          {!isReported ? (
            <>
              <div className="text-xs font-black text-rose-900 sm:text-sm">
                📝 未報案提示：先填報料表生成專屬尋寵連結
              </div>
              <p className="mt-0.5 text-xs font-semibold leading-relaxed text-rose-800">
                未報案用戶暫未有個案連結及街招，建議先喺 SOS 地圖填寫免費報料表，取得連結後再轉發街坊群組。
              </p>
            </>
          ) : (
            <>
              <div className="text-xs font-black text-emerald-900 sm:text-sm">
                ✅ 已報案提示：即時轉發 SOS 個案連結及下載 A4 街招
              </div>
              <p className="mt-0.5 text-xs font-semibold leading-relaxed text-emerald-800">
                請將已生成嘅 SOS 個案連結即時轉發至 WhatsApp 街坊群組及 Facebook 尋寵專頁，並下載 A4 街招張貼。
              </p>
            </>
          )}
        </div>

        {!config ? (
          <div className="mt-4 rounded-3xl border border-dashed border-amber-300 bg-amber-50/50 p-7 text-center">
            <div className="text-3xl">👆🐾</div>
            <div className="mt-2 text-sm font-black text-slate-900">
              請先於上方揀選走失毛孩嘅物種
            </div>
            <p className="mt-1 text-xs font-semibold text-slate-600">
              不同物種（狗／貓／雀／兔／倉鼠／龜／蜥蜴／其他）嘅搜救重點各有不同，揀選後即顯示專屬步驟。
            </p>
          </div>
        ) : (
          <>
            {/* Progress Bar */}
            <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-2.5 ring-1 ring-slate-200/80">
              <span className="text-xs font-black text-slate-800 sm:text-sm">
                {config.icon} {config.label}進度：{doneCount} / {allSteps.length} 項已打剔
              </span>
              <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-200 sm:w-40">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${Math.round((doneCount / Math.max(1, allSteps.length)) * 100)}%` }}
                />
              </div>
            </div>

            {/* First 1 Hour */}
            <div className="mt-5">
              <div className="flex items-center gap-2 text-sm font-black text-red-700">
                <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs">🚨 頭 1 小時</span>
                <span>立即行動</span>
              </div>
              <div className="mt-2.5 space-y-2">
                {config.firstHour.map((step) => {
                  const isDone = Boolean(checked[`${species}:${step.id}`]);
                  const stepText = getGoldenHourStepText(step, reportStatus);
                  return (
                    <label
                      key={step.id}
                      className={[
                        "flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition",
                        isDone
                          ? "border-emerald-200 bg-emerald-50/70"
                          : "border-red-100 bg-red-50/40 hover:bg-red-50/80",
                      ].join(" ")}
                    >
                      <input
                        type="checkbox"
                        checked={isDone}
                        onChange={() => toggle(step.id)}
                        className="mt-1 h-4 w-4 shrink-0 rounded accent-emerald-600"
                      />
                      <div className="text-left">
                        <div
                          className={[
                            "text-sm font-black",
                            isDone ? "text-emerald-800 line-through" : "text-slate-900",
                          ].join(" ")}
                        >
                          {stepText.title}
                        </div>
                        <div className="mt-0.5 text-xs font-medium leading-relaxed text-slate-700 sm:text-sm">
                          {stepText.detail}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* First 24 Hours */}
            <div className="mt-5">
              <div className="flex items-center gap-2 text-sm font-black text-amber-800">
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs">🌙 頭 24 小時</span>
                <span>擴大搜索與報備</span>
              </div>
              <div className="mt-2.5 space-y-2">
                {config.first24Hours.map((step) => {
                  const isDone = Boolean(checked[`${species}:${step.id}`]);
                  const stepText = getGoldenHourStepText(step, reportStatus);
                  return (
                    <label
                      key={step.id}
                      className={[
                        "flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition",
                        isDone
                          ? "border-emerald-200 bg-emerald-50/70"
                          : "border-amber-100 bg-amber-50/40 hover:bg-amber-50/80",
                      ].join(" ")}
                    >
                      <input
                        type="checkbox"
                        checked={isDone}
                        onChange={() => toggle(step.id)}
                        className="mt-1 h-4 w-4 shrink-0 rounded accent-emerald-600"
                      />
                      <div className="text-left">
                        <div
                          className={[
                            "text-sm font-black",
                            isDone ? "text-emerald-800 line-through" : "text-slate-900",
                          ].join(" ")}
                        >
                          {stepText.title}
                        </div>
                        <div className="mt-0.5 text-xs font-medium leading-relaxed text-slate-700 sm:text-sm">
                          {stepText.detail}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* Action Buttons */}
        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          {config ? (
            <button
              type="button"
              onClick={() => void handleCopyChecklist()}
              className="flex-1 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-black text-slate-800 shadow-sm transition hover:bg-slate-50"
            >
              {copied ? "✅ 已複製清單發給親友！" : `📋 複製（${config.label}）清單`}
            </button>
          ) : null}
          <Link
            href="/golden-hours"
            onClick={onClose}
            className="flex-1 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-center text-xs font-black text-sky-900 shadow-sm transition hover:bg-sky-100"
          >
            🔗 打開獨立清單頁
          </Link>
          {onGoToGuideVets ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onGoToGuideVets();
              }}
              className="flex-1 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-black text-emerald-800 shadow-sm transition hover:bg-emerald-100"
            >
              🏥 搵附近獸醫診所
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-2xl bg-red-600 px-4 py-3 text-xs font-black text-white shadow-md transition hover:bg-red-700"
          >
            {isReported ? "返回尋寵地圖" : "關閉"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
