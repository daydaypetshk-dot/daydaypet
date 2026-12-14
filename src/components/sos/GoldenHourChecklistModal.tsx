"use client";

import { useState } from "react";
import { createPortal } from "react-dom";

type GoldenHourChecklistModalProps = {
  open: boolean;
  mode?: "report_success" | "standalone";
  onClose: () => void;
  onGoToGuideVets?: () => void;
};

const FIRST_HOUR_STEPS = [
  {
    id: "h1-stay",
    title: "留一人喺走失原地留守",
    detail: "好多驚青毛孩受驚躲藏後會折返原位搵主人，切忌全家一齊離開現場，亦唔好大聲呼喝追趕。",
  },
  {
    id: "h1-scent",
    title: "原地放低有主人氣味嘅衣物／熟食／貓砂",
    detail: "將著過嘅衫、毛孩平日用開嘅毛巾或少量貓砂放喺走失處或大廈門口，靠熟悉氣味吸引佢返嚟。",
  },
  {
    id: "h1-poster",
    title: "即刻整好街招並貼滿 500 米內顯眼位",
    detail: "個案上架後可一鍵免費下載日日寵 A4 街招 PDF 及 IG Story 圖，先貼附近管理處、保安亭、停車場及垃圾站旁。",
  },
  {
    id: "h1-vet",
    title: "通知附近 3 公里內獸醫診所及 24 小時醫院",
    detail: "好心人執到毛孩通常會先帶去最近診所掃晶片；留低毛孩相片、晶片號碼同聯絡電話俾姑娘。",
  },
  {
    id: "h1-share",
    title: "即時轉發去當區街坊 WhatsApp 及 FB 尋寵群組",
    detail: "人愈早知、愈多雙眼幫手睇，頭 1 小時內尋回機率最高！",
  },
];

const FIRST_24H_STEPS = [
  {
    id: "h24-night",
    title: "把握深夜至凌晨（11pm–4am）安靜時段重返搜索",
    detail: "貓咪同細膽狗通常喺人車靜晒先敢走出嚟；帶強力手電筒照草叢、車底、花槽，留意眼睛反光。",
  },
  {
    id: "h24-hiding",
    title: "逐一排查 100 米內暗位（80% 貓咪匿喺附近）",
    detail: "重點檢查大廈後樓梯、天台、冷氣機槽、停車場車底、暗渠口、垃圾房同商場後巷。",
  },
  {
    id: "h24-official",
    title: "致電漁護署（1823）及愛協 SPCA（2711 1000）報備",
    detail: "提供晶片號碼、走失地點同特徵，並每日核對漁護署動物管理中心最新拾獲名單。",
  },
  {
    id: "h24-workers",
    title: "派街招俾清潔工、保安、地盤工人及餵貓義工",
    detail: "佢哋清晨同夜晚都喺街頭工作，係全港最常第一時間目擊走失毛孩嘅關鍵人物！",
  },
  {
    id: "h24-scam",
    title: "保持冷靜，嚴防假尋寵騙徒",
    detail: "切勿先轉帳「車費／醫藥費／贖金」俾陌生人；務必要求即時視像或指定動作實景相核實。",
  },
];

export default function GoldenHourChecklistModal({
  open,
  mode = "report_success",
  onClose,
  onGoToGuideVets,
}: GoldenHourChecklistModalProps) {
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);

  if (!open || typeof document === "undefined") return null;

  const toggle = (id: string) => {
    setChecked((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const totalCount = FIRST_HOUR_STEPS.length + FIRST_24H_STEPS.length;
  const doneCount = Object.values(checked).filter(Boolean).length;

  const handleCopyChecklist = async () => {
    const lines = [
      "⏱️【日日寵｜走失黃金時間行動清單】",
      "",
      "🚨 頭 1 小時（立即行動）：",
      ...FIRST_HOUR_STEPS.map((s) => `☐ ${s.title} — ${s.detail}`),
      "",
      "🌙 頭 24 小時（擴大搜索）：",
      ...FIRST_24H_STEPS.map((s) => `☐ ${s.title} — ${s.detail}`),
      "",
      "📞 緊急熱線：漁護署 1823｜愛協 SPCA 2711 1000",
      "🗺️ 日日寵 SOS 尋寵地圖：https://www.daydaypethk.com",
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
              <p className="mt-1 text-xs font-semibold leading-relaxed text-slate-600">
                {mode === "report_success"
                  ? "管理員將於短時間內審核上架並以電郵通知你。等待期間唔好慌，跟住以下「頭 1 小時／頭 24 小時」清單即時行動！"
                  : "冷靜深呼吸，逐項打剔完成以下黃金搜救步驟，大幅提高毛孩平安回家機會。"}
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

        {/* Progress Bar */}
        <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-2.5 ring-1 ring-slate-200/80">
          <span className="text-xs font-black text-slate-700">
            搜救進度：{doneCount} / {totalCount} 項已打剔
          </span>
          <div className="h-2 w-32 overflow-hidden rounded-full bg-slate-200 sm:w-44">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${Math.round((doneCount / totalCount) * 100)}%` }}
            />
          </div>
        </div>

        {/* First 1 Hour */}
        <div className="mt-5">
          <div className="flex items-center gap-2 text-sm font-black text-red-700">
            <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs">🚨 頭 1 小時</span>
            <span>黃金搶救期 · 立即行動</span>
          </div>
          <div className="mt-2.5 space-y-2">
            {FIRST_HOUR_STEPS.map((step) => {
              const isDone = Boolean(checked[step.id]);
              return (
                <label
                  key={step.id}
                  className={[
                    "flex cursor-pointer items-start gap-3 rounded-2xl border p-3 transition",
                    isDone
                      ? "border-emerald-200 bg-emerald-50/70"
                      : "border-red-100 bg-red-50/40 hover:bg-red-50/80",
                  ].join(" ")}
                >
                  <input
                    type="checkbox"
                    checked={isDone}
                    onChange={() => toggle(step.id)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-emerald-600"
                  />
                  <div className="text-left">
                    <div
                      className={[
                        "text-xs font-black sm:text-sm",
                        isDone ? "text-emerald-800 line-through" : "text-slate-900",
                      ].join(" ")}
                    >
                      {step.title}
                    </div>
                    <div className="mt-0.5 text-[11px] font-medium leading-relaxed text-slate-600">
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
            <span>擴大搜索 · 夜間黃金時段</span>
          </div>
          <div className="mt-2.5 space-y-2">
            {FIRST_24H_STEPS.map((step) => {
              const isDone = Boolean(checked[step.id]);
              return (
                <label
                  key={step.id}
                  className={[
                    "flex cursor-pointer items-start gap-3 rounded-2xl border p-3 transition",
                    isDone
                      ? "border-emerald-200 bg-emerald-50/70"
                      : "border-amber-100 bg-amber-50/40 hover:bg-amber-50/80",
                  ].join(" ")}
                >
                  <input
                    type="checkbox"
                    checked={isDone}
                    onChange={() => toggle(step.id)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-emerald-600"
                  />
                  <div className="text-left">
                    <div
                      className={[
                        "text-xs font-black sm:text-sm",
                        isDone ? "text-emerald-800 line-through" : "text-slate-900",
                      ].join(" ")}
                    >
                      {step.title}
                    </div>
                    <div className="mt-0.5 text-[11px] font-medium leading-relaxed text-slate-600">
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
            {copied ? "✅ 已複製清單發給親友！" : "📋 複製清單發給親友"}
          </button>
          {onGoToGuideVets ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onGoToGuideVets();
              }}
              className="flex-1 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-black text-emerald-800 shadow-sm transition hover:bg-emerald-100"
            >
              🏥 立即搵附近獸醫診所
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-2xl bg-red-600 px-4 py-3 text-xs font-black text-white shadow-md transition hover:bg-red-700"
          >
            {mode === "report_success" ? "好的，返回尋寵地圖" : "完成並關閉"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
