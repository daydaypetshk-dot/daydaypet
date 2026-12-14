import type { Metadata } from "next";
import Link from "next/link";

import { SiteFooter } from "@/components/SiteFooterNotice";

export const metadata: Metadata = {
  title: "關於我們｜日日寵 DayDayPet",
  description:
    "日日寵 DayDayPet 由 hkmamishop 營運，係香港一站式寵物平台，集合 SOS 尋寵地圖、寵物指南地圖、保險・Call車・上門服務、寵物領養牆同寵物市集。",
};

const HIGHLIGHTS = [
  {
    icon: "🚨",
    title: "SOS 尋寵地圖",
    desc: "即時整合全港走失、目擊及拾獲毛孩個案，支援 1 分鐘免費生成 A4 尋寵街招 PDF、IG Story 轉發圖及即時目擊時間軸。",
    href: "/?mode=sos",
  },
  {
    icon: "🗺️",
    title: "香港寵物指南地圖",
    desc: "收錄全港 550+ 寵物公園、24 小時獸醫、珍禽異獸診所、寵物友善商場、酒店、美容、泳池樂園及寵物善終地點。",
    href: "/?mode=guide",
  },
  {
    icon: "🚗",
    title: "保險・Call車・上門服務",
    desc: "精選香港寵物保險、24 小時寵物接送 Pet Taxi、上門保姆、美容訓練及寵物移民專區，一頁比較聯絡。",
    href: "/services",
  },
  {
    icon: "❤️",
    title: "寵物領養牆",
    desc: "連結本地動保義工與愛心家庭，提供透明免費嘅毛孩領養配對資訊。",
    href: "/adopt",
  },
  {
    icon: "🛍️",
    title: "寵物市集與商戶中心",
    desc: "集合香港認證寵物商戶精選產品與市民二手轉贈，商戶可免費認領專頁、回覆評論及展示商品。",
    href: "/shop",
  },
];

export default function AboutPage() {
  return (
    <div className="min-h-[100svh] bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2 text-base font-black text-slate-900">
            <span>🐾</span>
            <span>日日寵 DayDayPet</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-black text-slate-700 transition hover:bg-slate-200"
            >
              返回地圖主頁
            </Link>
            <Link
              href="/merchant"
              className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-black text-white transition hover:bg-slate-800"
            >
              🏪 商戶入駐
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        <section className="rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-amber-50/70 p-6 shadow-sm sm:p-10">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-black text-emerald-800">
            <span>🐾</span>
            <span>關於日日寵 DayDayPet</span>
          </div>
          <h1 className="mt-4 text-2xl font-black tracking-tight text-slate-900 sm:text-4xl">
            毛孩大小事，日日寵幫手。
          </h1>
          <p className="mt-4 max-w-3xl text-sm font-semibold leading-relaxed text-slate-700 sm:text-base">
            日日寵 DayDayPet 由 <strong>hkmamishop</strong> 營運，係香港一站式寵物平台，集合 SOS 尋寵地圖、寵物指南地圖、保險・Call車・上門服務、寵物領養牆同寵物市集，幫毛孩家長搵齊所需，幫商戶接觸更多客人。
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <a
              href="https://wa.me/85293597785"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-black text-white shadow-sm transition hover:bg-emerald-700"
            >
              💬 WhatsApp 聯絡我們（9359 7785）
            </a>
            <Link
              href="/merchant"
              className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-black text-slate-800 shadow-sm transition hover:bg-slate-50"
            >
              🏪 免費商戶入駐及方案
            </Link>
          </div>
        </section>

        <section className="mt-8">
          <h2 className="text-lg font-black text-slate-900">平台五大核心板塊</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {HIGHLIGHTS.map((item) => (
              <Link
                key={item.title}
                href={item.href}
                className="group rounded-3xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md"
              >
                <div className="text-2xl">{item.icon}</div>
                <div className="mt-2.5 text-base font-black text-slate-900 group-hover:text-emerald-700">
                  {item.title} →
                </div>
                <p className="mt-1.5 text-xs font-semibold leading-relaxed text-slate-600">{item.desc}</p>
              </Link>
            ))}
          </div>
        </section>

        <section className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-black text-slate-900">🏢 營運公司與聯絡方式</h2>
            <dl className="mt-3 space-y-2.5 text-sm font-semibold text-slate-700">
              <div>
                <dt className="text-xs font-bold text-slate-500">營運公司</dt>
                <dd className="mt-0.5 font-black text-slate-900">hkmamishop</dd>
              </div>
              <div>
                <dt className="text-xs font-bold text-slate-500">門市／聯絡地址</dt>
                <dd className="mt-0.5">屯門澤豐花園商場地庫 LG30 號舖</dd>
              </div>
              <div>
                <dt className="text-xs font-bold text-slate-500">官方 WhatsApp</dt>
                <dd className="mt-0.5">
                  <a
                    href="https://wa.me/85293597785"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-black text-emerald-700 underline underline-offset-2"
                  >
                    +852 9359 7785
                  </a>
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-black text-slate-900">ℹ️ 資料來源與免責聲明</h2>
            <ul className="mt-3 list-disc space-y-2 pl-4 text-xs font-semibold leading-relaxed text-slate-600">
              <li>香港寵物公園及寵物共享公園資料參考自康樂及文化事務署（LCSD）及政府「資料一線通（DATA.GOV.HK）」。</li>
              <li>商戶地址、營業時間、收費及條款僅供參考，實際情況以相關商戶、診所或機構最新公佈為準。</li>
              <li>SOS 尋寵報料、領養牆及二手市集均由熱心市民或義工自行發佈，本平台不涉及任何金錢交易或抽佣。</li>
            </ul>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
