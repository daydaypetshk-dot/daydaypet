import type { Metadata } from "next";
import Link from "next/link";

import { SiteFooter } from "@/components/SiteFooterNotice";

export const metadata: Metadata = {
  title: "私隱政策｜日日寵 DayDayPet",
  description: "日日寵 DayDayPet（hkmamishop）個人資料私隱收集聲明及保護政策。",
};

export default function PrivacyPage() {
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
            <h1 className="text-2xl font-black text-slate-900 sm:text-3xl">私隱政策（Privacy Policy）</h1>
            <p className="mt-1.5 text-xs font-semibold text-slate-500">
              最後更新日期：2026 年 12 月 · 營運公司：hkmamishop（屯門澤豐花園商場地庫 LG30 號舖）
            </p>
          </div>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-black text-slate-900">1. 我們收集的資料</h2>
            <p>
              日日寵 DayDayPet 遵循香港《個人資料（私隱）條例》（第 486 章）處理用戶資料。當你登入帳戶、發佈 SOS 尋寵報料、建立毛孩電子護照、提交商戶認領申請或遞交領養／暫托申請表時，我們只會收集提供該服務所必需的資料（例如電郵地址、聯絡電話、相片及申請表內容）。
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-black text-slate-900">2. 敏感文件與私隱保護措施</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li><strong>商戶認領證明文件</strong>（如商業登記證副本）僅儲存於加密私人儲存桶，只供管理員核實身份，絕不公開顯示。</li>
              <li><strong>毛孩護照晶片／腳環號碼</strong>僅供會員本人私人備忘，不會公開或提供第三方查詢。</li>
              <li><strong>領養／暫托實名申請表</strong>（姓名、居住地址、電話、養寵經驗）只會傳送予負責該動物之領養機構或義工作審核用途，絕不向公眾公開。</li>
              <li><strong>SOS 尋寵防騙保護</strong>：預設隱藏報料人電話號碼並設防騙倒數提示，保障毛孩家長免受滋擾。</li>
            </ul>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-black text-slate-900">3. 資料用途與第三方服務</h2>
            <p>
              我們不會出售或出租你的個人資料予第三方。平台使用 Supabase（資料庫及身份驗證）、Vercel（網站託管）及 Resend（系統通知電郵）等雲端服務維持正常運作，所有連線均經 HTTPS 加密傳輸。
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-black text-slate-900">4. 查閱、更正及刪除資料</h2>
            <p>
              你有權隨時查閱、更正或要求刪除你在本平台提交的個人資料、尋寵案件或毛孩護照。如需協助，請透過官方 WhatsApp{" "}
              <a href="https://wa.me/85293597785" target="_blank" rel="noopener noreferrer" className="font-black text-emerald-700 underline">
                +852 9359 7785
              </a>{" "}
              聯絡 hkmamishop。
            </p>
          </section>
        </article>
      </main>

      <SiteFooter />
    </div>
  );
}
