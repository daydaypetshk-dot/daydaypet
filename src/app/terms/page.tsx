import type { Metadata } from "next";
import Link from "next/link";

import { SiteFooter } from "@/components/SiteFooterNotice";

export const metadata: Metadata = {
  title: "使用條款｜日日寵 DayDayPet",
  description: "日日寵 DayDayPet（hkmamishop）平台使用條款、醫療及交易免責聲明。",
};

export default function TermsPage() {
  return (
    <div className="min-h-[100svh] bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2 text-base font-black text-slate-900">
            <span>🐾</span>
            <span>日日寵 DayDayPet</span>
          </Link>
          <Link href="/" className="rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-black text-slate-700 hover:bg-slate-200">
            返回主頁
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <article className="space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
          <div>
            <h1 className="text-2xl font-black text-slate-900 sm:text-3xl">使用條款（Terms of Use）</h1>
            <p className="mt-1.5 text-xs font-semibold text-slate-500">
              最後更新日期：2026 年 12 月 · 營運公司：hkmamishop
            </p>
          </div>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-black text-slate-900">1. 平台定位</h2>
            <p>
              日日寵 DayDayPet 為香港一站式寵物資訊及社群工具平台，提供 SOS 尋寵地圖、香港寵物指南、寵物圖鑑、領養資訊牆、優惠券及寵物市集櫥窗。使用本平台即表示你同意遵守本條款及香港特別行政區相關法例。
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-black text-slate-900">2. 醫療與健康免責聲明</h2>
            <p>
              本平台「寵物圖鑑」、「寵物小知識專欄」及任何用戶分享所載之飲食、照顧、健康及應急處理內容，僅供一般資訊參考，並不構成專業獸醫診斷、治療或醫療建議。如寵物出現不適、受傷或疑似中毒症狀，請立即諮詢香港註冊獸醫或前往 24 小時獸醫醫院求診。
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-black text-slate-900">3. 領養、市集及商戶資訊免責</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li><strong>領養牆與機構工具</strong>：本平台僅提供資訊及申請表工具，所有領養及暫托批核權完全歸屬相關領養機構或義工，嚴禁任何形式之動物買賣或變相收費。</li>
              <li><strong>寵物市集與優惠券</strong>：商品交易、免費試食領取及優惠券核銷均由用戶與商戶直接進行，本平台不參與金錢交易、不抽取佣金，亦不對個別商品或服務作擔保。</li>
              <li><strong>指南地圖資料</strong>：商戶營業時間、地址及收費僅供參考，請以商戶或政府部門最新公佈為準。</li>
            </ul>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-black text-slate-900">4. 禁止行為</h2>
            <p>
              用戶不得於本平台發佈虛假尋寵資訊、冒認商戶認領、進行動物買賣、散播詐騙連結或侵犯他人私隱。管理員有權隨時下架違規內容並終止相關帳戶權限。
            </p>
          </section>
        </article>
      </main>

      <SiteFooter />
    </div>
  );
}
