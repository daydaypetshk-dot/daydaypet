"use client";

import Link from "next/link";
import { useState } from "react";

import { SiteFooter } from "@/components/SiteFooterNotice";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";
import {
  getGoldenHourConfig,
  GOLDEN_HOUR_SPECIES_LIST,
  type GoldenHourSpecies,
} from "@/lib/sos/golden-hour-data";

export default function GoldenHoursPageClient() {
  const [species, setSpecies] = useState<GoldenHourSpecies | null>(null);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);

  const config = species ? getGoldenHourConfig(species) : null;
  const allSteps = config ? [...config.firstHour, ...config.first24Hours] : [];
  const doneCount =
    species && config
      ? allSteps.filter((s) => Boolean(checked[`${species}:${s.id}`])).length
      : 0;

  const formatUnreportedDetail = (stepId: string, rawDetail: string) => {
    if (stepId === "common-h1-share") {
      return "建議先喺日日寵 SOS 免費報料取得專屬個案連結及 A4 街招，再轉發至 WhatsApp 街坊群組及 Facebook 尋寵專頁。";
    }
    if (stepId === "common-h1-poster") {
      return "先於日日寵 SOS 免費報料即可一鍵生成 A4 街招 PDF 及 IG Story 轉發圖，張貼於附近大廈管理處、保安亭、停車場及顯眼出入口。";
    }
    return rawDetail;
  };

  const toggle = (stepId: string) => {
    if (!species) return;
    const key = `${species}:${stepId}`;
    setChecked((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleCopy = async () => {
    if (!config) return;
    const lines = [
      `⏱️【日日寵｜走失黃金時間行動清單（${config.icon} ${config.label}）】`,
      "",
      "🚨 頭 1 小時（立即行動）：",
      ...config.firstHour.map((s) => `☐ ${s.title} — ${formatUnreportedDetail(s.id, s.detail)}`),
      "",
      "🌙 頭 24 小時（擴大搜索與報備）：",
      ...config.first24Hours.map((s) => `☐ ${s.title} — ${formatUnreportedDetail(s.id, s.detail)}`),
      "",
      "🗺️ 日日寵尋寵清單：https://www.daydaypethk.com/golden-hours",
    ].join("\n");
    try {
      await navigator.clipboard.writeText(lines);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore
    }
  };

  return (
    <div className="min-h-[100svh] bg-slate-50 text-slate-900">
      <UnifiedSiteHeader activeNav="sos" />

      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
        <section className="rounded-3xl border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-rose-50/70 p-6 shadow-sm sm:p-8">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-black text-amber-900">
            <span>⏱️</span>
            <span>毋須報案 · 隨時免費查閱</span>
          </div>
          <h1 className="mt-3 text-2xl font-black text-slate-950 sm:text-3xl">
            寵物走失黃金時間行動清單
          </h1>
          <p className="mt-2 text-sm font-semibold leading-relaxed text-slate-700 sm:text-base">
            請先選擇毛孩物種（狗／貓／雀／兔／倉鼠／龜／蜥蜴／其他），逐項打剔完成頭 1 小時及頭 24 小時對應步驟。
          </p>

          {/* 8-Species Selector */}
          <div className="mt-5 flex flex-wrap gap-2">
            {GOLDEN_HOUR_SPECIES_LIST.map((sp) => (
              <button
                key={sp.key}
                type="button"
                onClick={() => {
                  setSpecies(sp.key);
                  setCopied(false);
                }}
                className={[
                  "rounded-full px-4 py-2 text-sm font-black transition",
                  species === sp.key
                    ? "bg-slate-900 text-white shadow-sm"
                    : "bg-white text-slate-800 ring-1 ring-slate-300 hover:bg-slate-100",
                ].join(" ")}
              >
                {sp.icon} {sp.label}
              </button>
            ))}
          </div>
        </section>

        {!config ? (
          <section className="mt-6 rounded-3xl border border-dashed border-amber-300 bg-white p-10 text-center shadow-sm">
            <div className="text-4xl">👆🐾</div>
            <h2 className="mt-3 text-lg font-black text-slate-900">請先於上方揀選毛孩物種</h2>
            <p className="mt-1.5 text-sm font-semibold text-slate-600">
              揀選對應物種後，畫面即會顯示專屬嘅頭 1 小時與頭 24 小時行動清單。
            </p>
          </section>
        ) : (
          <>
            {/* Progress & Quick Actions */}
            <section className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <div className="flex items-center gap-3">
                <span className="text-sm font-black text-slate-900">
                  {config.icon} {config.label}進度：{doneCount} / {allSteps.length} 項
                </span>
                <div className="h-2.5 w-32 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${Math.round((doneCount / Math.max(1, allSteps.length)) * 100)}%` }}
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-black text-white hover:bg-slate-800"
                >
                  {copied ? "✅ 已複製清單" : `📋 複製（${config.label}）清單`}
                </button>
                <Link
                  href="/?mode=sos"
                  className="rounded-xl bg-red-600 px-4 py-2 text-xs font-black text-white hover:bg-red-700"
                >
                  🚨 前往 SOS 報料
                </Link>
              </div>
            </section>

            {/* First 1 Hour */}
            <section className="mt-6">
              <h2 className="flex items-center gap-2 text-base font-black text-red-800">
                <span className="rounded-full bg-red-100 px-3 py-1 text-xs">🚨 頭 1 小時</span>
                <span>立即行動</span>
              </h2>
              <div className="mt-3 space-y-2.5">
                {config.firstHour.map((step) => {
                  const isDone = Boolean(checked[`${species}:${step.id}`]);
                  return (
                    <label
                      key={step.id}
                      className={[
                        "flex cursor-pointer items-start gap-3 rounded-2xl border bg-white p-4 shadow-sm transition",
                        isDone ? "border-emerald-300 bg-emerald-50/60" : "border-red-100 hover:border-red-200",
                      ].join(" ")}
                    >
                      <input
                        type="checkbox"
                        checked={isDone}
                        onChange={() => toggle(step.id)}
                        className="mt-1 h-4 w-4 shrink-0 rounded accent-emerald-600"
                      />
                      <div>
                        <div
                          className={[
                            "text-base font-black",
                            isDone ? "text-emerald-800 line-through" : "text-slate-950",
                          ].join(" ")}
                        >
                          {step.title}
                        </div>
                        <p className="mt-1 text-sm font-medium leading-relaxed text-slate-700">
                          {formatUnreportedDetail(step.id, step.detail)}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </section>

            {/* First 24 Hours */}
            <section className="mt-7">
              <h2 className="flex items-center gap-2 text-base font-black text-amber-900">
                <span className="rounded-full bg-amber-100 px-3 py-1 text-xs">🌙 頭 24 小時</span>
                <span>擴大搜索與報備</span>
              </h2>
              <div className="mt-3 space-y-2.5">
                {config.first24Hours.map((step) => {
                  const isDone = Boolean(checked[`${species}:${step.id}`]);
                  return (
                    <label
                      key={step.id}
                      className={[
                        "flex cursor-pointer items-start gap-3 rounded-2xl border bg-white p-4 shadow-sm transition",
                        isDone ? "border-emerald-300 bg-emerald-50/60" : "border-amber-100 hover:border-amber-200",
                      ].join(" ")}
                    >
                      <input
                        type="checkbox"
                        checked={isDone}
                        onChange={() => toggle(step.id)}
                        className="mt-1 h-4 w-4 shrink-0 rounded accent-emerald-600"
                      />
                      <div>
                        <div
                          className={[
                            "text-base font-black",
                            isDone ? "text-emerald-800 line-through" : "text-slate-950",
                          ].join(" ")}
                        >
                          {step.title}
                        </div>
                        <p className="mt-1 text-sm font-medium leading-relaxed text-slate-700">
                          {formatUnreportedDetail(step.id, step.detail)}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
