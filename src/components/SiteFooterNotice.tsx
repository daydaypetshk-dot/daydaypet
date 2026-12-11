"use client";

import Link from "next/link";
import { useState } from "react";
import { createPortal } from "react-dom";

const BUILD_TAG =
  (process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || "").slice(0, 7) || "20261211-r5";

function AttributionModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 text-slate-800 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-slate-900">ℹ️ 資料來源與免責聲明</h2>
            <p className="mt-0.5 text-xs text-slate-500">日日寵 DayDayPet · 香港寵物資訊及尋寵平台</p>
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

        <div className="mt-4 space-y-4 text-xs leading-relaxed text-slate-600 sm:text-sm">
          <section className="rounded-2xl bg-slate-50 p-3.5">
            <h3 className="font-black text-slate-800">1. 公開資料來源備註</h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-4">
              <li>
                <strong>香港寵物公園資料</strong>：參考自香港特別行政區政府「資料一線通（DATA.GOV.HK）」及康樂及文化事務署（LCSD）公開場地資訊。
              </li>
              <li>
                <strong>商戶基本資訊、評分及部分相片</strong>：部分資料及評分來源自 Google Maps / Places Platform，並由商戶或平台定期核實更新。
              </li>
              <li>
                <strong>互動地圖底圖</strong>：由 OpenStreetMap 貢獻者（© OpenStreetMap contributors）及 Leaflet 提供。
              </li>
            </ul>
          </section>

          <section className="rounded-2xl bg-amber-50/70 p-3.5">
            <h3 className="font-black text-slate-800">2. 免責聲明</h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-4">
              <li>
                本平台所載之商戶地址、營業時間、收費參考、保險及上門服務條款僅供參考，實際情況以相關商戶、診所或政府部門最新公佈為準。
              </li>
              <li>
                <strong>SOS 尋寵報料、寵物領養及二手市集／免費轉贈</strong>均由熱心市民、義工或動保機構自行發佈，本平台不涉及任何金錢交易或中介保證，交收及領養前請自行核實雙方身份與詳情。
              </li>
            </ul>
          </section>

          <section className="rounded-2xl border border-slate-200 p-3.5">
            <h3 className="font-black text-slate-800">3. 資料更正或商戶認領</h3>
            <p className="mt-1.5">
              如發現任何地點資料有誤、已結業、相片版權疑問，或商戶希望免費認領專頁自行管理資訊，歡迎透過商戶中心提交申請。
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link
                href="/merchant"
                onClick={onClose}
                className="inline-flex items-center rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-black text-white transition hover:bg-slate-800"
              >
                🏪 前往商戶中心 / 資料更正
              </Link>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-200"
              >
                我知道了
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Clean minimal footer for scrollable pages (/services, /adopt, /shop, /guide/[id]).
 */
export function SiteFooter() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <footer className="mt-12 border-t border-slate-200/80 bg-white/80">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-6 text-xs text-slate-500 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <p className="font-semibold text-slate-600">
              © {new Date().getFullYear()} 日日寵 DayDayPet · 香港寵物資訊及尋寵平台
            </p>
            <p className="leading-relaxed">
              資料來源參考自康樂及文化事務署（LCSD）／資料一線通（DATA.GOV.HK）、Google Maps、OpenStreetMap 及熱心社群提供，實際營業與收費以商戶及機構最新公佈為準。
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="font-bold text-slate-700 underline decoration-slate-300 underline-offset-4 transition hover:text-slate-900"
            >
              ℹ️ 完整資料來源與免責聲明
            </button>
            <Link
              href="/merchant"
              className="font-bold text-slate-700 underline decoration-slate-300 underline-offset-4 transition hover:text-slate-900"
            >
              🏪 商戶認領／資料更正
            </Link>
            <span className="font-mono text-[10px] text-slate-400" data-build={BUILD_TAG}>
              build {BUILD_TAG}
            </span>
          </div>
        </div>
      </footer>
      <AttributionModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/**
 * Compact trigger button for the full-screen map sidebar / footer.
 */
export function MapAttributionLink({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-build={BUILD_TAG}
        className={[
          "inline-flex items-center gap-1 rounded-full bg-slate-100/90 px-2.5 py-1 text-[11px] font-bold text-slate-500 transition hover:bg-slate-200/80 hover:text-slate-700",
          className,
        ].join(" ")}
      >
        <span>ℹ️</span>
        <span>資料來源與免責聲明</span>
        <span className="ml-1 font-mono text-[9px] text-slate-400">· {BUILD_TAG}</span>
      </button>
      <AttributionModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}
