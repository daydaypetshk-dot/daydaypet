"use client";

import Link from "next/link";
import { useState } from "react";
import { createPortal } from "react-dom";

const BUILD_TAG =
  (process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || "").slice(0, 7) || "20261211-r5";

function PwaInstallModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-3xl bg-white p-6 text-slate-800 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-slate-900">📲 將「日日寵」加入主畫面（免下載 App）</h2>
            <p className="mt-0.5 text-xs font-semibold text-slate-500">
              免去 App Store 下載、唔佔手機容量，一撳即開全港尋寵地圖同寵物指南！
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

        <div className="mt-4 space-y-3 text-xs leading-relaxed text-slate-700">
          <div className="rounded-2xl bg-slate-50 p-3.5">
            <div className="font-black text-slate-900">🍎 iPhone（Safari 瀏覽器）</div>
            <ol className="mt-1.5 list-decimal space-y-1 pl-4 font-semibold">
              <li>用 Safari 打開日日寵網站</li>
              <li>點擊畫面最下方中間嘅 <strong>「分享」圖示（方格加向上箭嘴）</strong></li>
              <li>向上滑動，揀選 <strong>「加入主畫面」</strong> 再按右上角 <strong>「加入」</strong> 即可！</li>
            </ol>
          </div>
          <div className="rounded-2xl bg-emerald-50/70 p-3.5">
            <div className="font-black text-slate-900">🤖 Android（Chrome 瀏覽器）</div>
            <ol className="mt-1.5 list-decimal space-y-1 pl-4 font-semibold">
              <li>用 Chrome 打開日日寵網站</li>
              <li>點擊右上角 <strong>「⋮」選單</strong></li>
              <li>揀選 <strong>「安裝應用程式」</strong> 或 <strong>「加至主畫面」</strong> 即完成！</li>
            </ol>
          </div>
          <div className="rounded-2xl bg-sky-50/70 p-3.5">
            <div className="font-black text-slate-900">💻 電腦版（Chrome / Edge）</div>
            <p className="mt-1 font-semibold">
              點擊網址列最右邊嘅 <strong>「安裝日日寵」</strong> 圖示，即可建立桌面捷徑，隨時一鍵打開。
            </p>
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl bg-slate-900 px-5 py-2.5 text-xs font-black text-white hover:bg-slate-800"
          >
            明白，關閉
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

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
          <section className="rounded-2xl bg-emerald-50/70 p-3.5">
            <h3 className="font-black text-slate-800">🐾 關於日日寵 DayDayPet</h3>
            <p className="mt-1.5 leading-relaxed text-slate-700">
              日日寵 DayDayPet 由 hkmamishop 營運，係香港一站式寵物平台，集合 SOS 尋寵地圖、寵物指南地圖、保險/Call車/上門/網店、寵物領養牆同寵物市集，幫毛孩家長搵齊所需，幫商戶接觸更多客人。毛孩大小事，日日寵幫手。
            </p>
            <p className="mt-1.5 font-bold text-slate-800">
              hkmamishop｜屯門澤豐花園商場地庫 LG30 號舖 · 聯絡 WhatsApp：
              <a
                href="https://wa.me/85293597785"
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-700 underline underline-offset-2"
              >
                93597785
              </a>
            </p>
          </section>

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
  const [pwaOpen, setPwaOpen] = useState(false);

  return (
    <>
      <footer className="mt-12 border-t border-slate-200/80 bg-white/80">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-5 text-xs text-slate-500 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <p className="font-bold text-slate-700">
              日日寵 DayDayPet（hkmamishop）｜屯門澤豐花園商場地庫 LG30 號舖 ·{" "}
              <a
                href="https://wa.me/85293597785"
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-700 underline underline-offset-2 hover:text-emerald-800"
              >
                WhatsApp：9359 7785
              </a>
            </p>
            <p className="text-[11px] text-slate-400">
              © {new Date().getFullYear()} 日日寵 DayDayPet · hkmamishop. All rights reserved.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <Link
              href="/breeds"
              className="font-bold text-slate-700 underline decoration-slate-300 underline-offset-4 transition hover:text-slate-900"
            >
              📖 寵物圖鑑
            </Link>
            <Link
              href="/articles"
              className="font-bold text-slate-700 underline decoration-slate-300 underline-offset-4 transition hover:text-slate-900"
            >
              📚 寵物小知識
            </Link>
            <Link
              href="/coupons"
              className="font-bold text-slate-700 underline decoration-slate-300 underline-offset-4 transition hover:text-slate-900"
            >
              🎟️ 優惠券
            </Link>
            <Link
              href="/about"
              className="font-bold text-slate-700 underline decoration-slate-300 underline-offset-4 transition hover:text-slate-900"
            >
              🐾 關於我們
            </Link>
            <button
              type="button"
              onClick={() => setPwaOpen(true)}
              className="font-bold text-emerald-700 underline decoration-emerald-300 underline-offset-4 transition hover:text-emerald-900"
            >
              📲 加入主畫面
            </button>
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="font-bold text-slate-700 underline decoration-slate-300 underline-offset-4 transition hover:text-slate-900"
            >
              ℹ️ 資料來源與免責聲明
            </button>
            <Link
              href="/privacy"
              className="font-bold text-slate-600 underline decoration-slate-300 underline-offset-4 transition hover:text-slate-900"
            >
              私隱政策
            </Link>
            <Link
              href="/terms"
              className="font-bold text-slate-600 underline decoration-slate-300 underline-offset-4 transition hover:text-slate-900"
            >
              使用條款
            </Link>
            <Link
              href="/merchant#pricing"
              className="font-bold text-emerald-700 underline decoration-emerald-300 underline-offset-4 transition hover:text-emerald-900"
            >
              💎 商戶收費方案
            </Link>
            <Link
              href="/merchant"
              className="font-bold text-slate-700 underline decoration-slate-300 underline-offset-4 transition hover:text-slate-900"
            >
              🏪 商戶入駐
            </Link>
          </div>
        </div>
      </footer>
      <AttributionModal open={open} onClose={() => setOpen(false)} />
      <PwaInstallModal open={pwaOpen} onClose={() => setPwaOpen(false)} />
    </>
  );
}

/**
 * Compact trigger button for the full-screen map sidebar / footer.
 */
export function MapAttributionLink({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [pwaOpen, setPwaOpen] = useState(false);

  return (
    <>
      <div className="inline-flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setPwaOpen(true)}
          className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-black text-emerald-700 ring-1 ring-emerald-200 transition hover:bg-emerald-100"
        >
          <span>📲</span>
          <span>加入主畫面</span>
        </button>
        <Link
          href="/about"
          className="inline-flex items-center gap-1 rounded-full bg-slate-100/90 px-2.5 py-1 text-[11px] font-bold text-slate-600 transition hover:bg-slate-200/80 hover:text-slate-800"
        >
          <span>🐾</span>
          <span>關於我們</span>
        </Link>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={[
            "inline-flex items-center gap-1 rounded-full bg-slate-100/90 px-2.5 py-1 text-[11px] font-bold text-slate-500 transition hover:bg-slate-200/80 hover:text-slate-700",
            className,
          ].join(" ")}
        >
          <span>ℹ️</span>
          <span>資料來源與免責聲明</span>
        </button>
      </div>
      <AttributionModal open={open} onClose={() => setOpen(false)} />
      <PwaInstallModal open={pwaOpen} onClose={() => setPwaOpen(false)} />
    </>
  );
}
