"use client";

import Link from "next/link";
import { useState } from "react";
import { createPortal } from "react-dom";

import {
  getGoldenHourConfig,
  GOLDEN_HOUR_SPECIES_LIST,
  type GoldenHourSpecies,
} from "@/lib/sos/golden-hour-data";

type GoldenHourChecklistModalProps = {
  open: boolean;
  mode?: "report_success" | "standalone";
  initialSpecies?: GoldenHourSpecies;
  onClose: () => void;
  onGoToGuideVets?: () => void;
};

export default function GoldenHourChecklistModal({
  open,
  mode = "report_success",
  initialSpecies = "dog",
  onClose,
  onGoToGuideVets,
}: GoldenHourChecklistModalProps) {
  const [species, setSpecies] = useState<GoldenHourSpecies>(initialSpecies);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);

  if (!open || typeof document === "undefined") return null;

  const config = getGoldenHourConfig(species);
  const allSteps = [...config.firstHour, ...config.first24Hours];
  const doneCount = allSteps.filter((s) => Boolean(checked[s.id])).length;

  const toggle = (id: string) => {
    setChecked((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopyChecklist = async () => {
    const lines = [
      `⏱️【日日寵｜走失黃金時間行動清單（${config.icon} ${config.label}）】`,
      "",
      "🚨 頭 1 小時（立即行動）：",
      ...config.firstHour.map((s) => `☐ ${s.title} — ${s.detail}`),
      "",
      "🌙 頭 24 小時（持續搜索與報備）：",
      ...config.first24Hours.map((s) => `☐ ${s.title} — ${s.detail}`),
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
          <div className="flex items-start gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-100 via-rose-100 to-emerald-100 text-2xl shadow-sm">
              {mode === "report_success" ? "🐾" : "⏱️"}
            </div>
            <div>
              <div className="text-lg font-black text-slate-900 sm:text-xl">
                {mode === "report_success"
                  ? "報料成功！已進入審核階段"
                  : "⏱️ 走失黃金時間行動清單"}
              </div>
              <p className="mt-1 text-xs font-semibold leading-relaxed text-slate-600 sm:text-sm">
                {mode === "report_success"
                  ? "管理員將於短時間內審核上架並以電郵通知你。先揀對應物種，跟住以下步驟逐項處理："
                  : "毋須報案即可隨時查閱。請先揀選毛孩物種，顯示對應嘅頭 1 小時及頭 24 小時行動清單："}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-black text-slate-600 hover:bg-slate-200"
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
              onClick={() => setSpecies(sp.key)}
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

        {/* Progress Bar */}
        <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-2.5 ring-1 ring-slate-200/80">
          <span className="text-xs font-black text-slate-800 sm:text-sm">
            {config.icon} {config.label}搜救進度：{doneCount} / {allSteps.length} 項已打剔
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
              const isDone = Boolean(checked[step.id]);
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
                      {step.title}
                    </div>
                    <div className="mt-0.5 text-xs font-medium leading-relaxed text-slate-700 sm:text-sm">
                      {step.detail}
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
              const isDone = Boolean(checked[step.id]);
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
                      {step.title}
                    </div>
                    <div className="mt-0.5 text-xs font-medium leading-relaxed text-slate-700 sm:text-sm">
                      {step.detail}
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => void handleCopyChecklist()}
            className="flex-1 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-black text-slate-800 shadow-sm transition hover:bg-slate-50"
          >
            {copied ? "✅ 已複製清單發給親友！" : `📋 複製（${config.label}）清單`}
          </button>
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
            {mode === "report_success" ? "返回尋寵地圖" : "關閉"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
