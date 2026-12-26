import type { Metadata } from "next";

import { SiteFooter } from "@/components/SiteFooterNotice";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";

export const metadata: Metadata = {
  title: "私隱政策｜日日寵 DayDayPet",
  description: "日日寵 DayDayPet（hkmamishop）個人資料私隱收集聲明、Cookies、定位數據、保留期限及聯絡方式。",
};

export default function PrivacyPage() {
  return (
    <div className="min-h-[100svh] bg-slate-50 text-slate-900">
      <UnifiedSiteHeader />

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <article className="space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
          <div>
            <h1 className="text-2xl font-black text-slate-900 sm:text-3xl">私隱政策（Privacy Policy）</h1>
            <p className="mt-1.5 text-xs font-semibold text-slate-500">
              最後更新日期：2026 年 12 月 · 營運公司：hkmamishop（屯門澤豐花園商場地庫 LG30 號舖）
            </p>
          </div>

          <section className="space-y-3 text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-black text-slate-900">1. 我們收集的資料</h2>
            <p>
              日日寵 DayDayPet 遵循香港《個人資料（私隱）條例》（第 486 章）處理用戶資料。當你登入帳戶、發佈走失尋寵報料、建立毛孩電子護照、領取優惠券或提交商戶認領申請時，我們只會收集提供該服務所必需的資料（例如電郵地址、聯絡電話、相片及核實文件）。本平台不收取亦不儲存領養或暫托實名申請表，市民申請領養／暫托須直接聯絡相關負責機構。
            </p>
            <div className="space-y-2">
              <p>本平台按不同服務收集以下資料，各有特定用途：</p>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  <strong>帳戶資料</strong>：當你註冊或登入時收集名稱、電郵地址及頭像（經 Google 登入者來自你的 Google 帳戶），用作建立及識別帳戶、登入驗證及寄出系統通知。
                </li>
                <li>
                  <strong>SOS 尋寵報料</strong>：當你發佈走失／拾獲報料時收集聯絡電話（可選擇隱藏）、寵物相片、走失地點及描述，用作刊登個案、協助協尋及讓目擊者聯絡你。
                </li>
                <li>
                  <strong>毛孩電子護照</strong>：當你建立護照時收集寵物名稱、品種、性別、生日、相片及你自願填寫的備忘資料（如晶片／腳環號碼），只供你本人管理毛孩身份紀錄，不會公開予第三方查詢。
                </li>
                <li>
                  <strong>商戶認領及上架</strong>：當商戶提交認領或上架申請時收集聯絡電郵、電話及核實文件（如商業登記證副本），只用作核實身份及管理商戶頁面，核實文件存放於加密私人儲存空間，絕不公開。
                </li>
                <li>
                  <strong>優惠券及站內訊息</strong>：當你領取優惠券或使用站內訊息時，系統會記錄領取紀錄及訊息內容，用作核對使用資格及提供通訊功能。
                </li>
              </ul>
              <p>除上述提供服務所必需的情況外，我們不會收集與服務無關的個人資料。</p>
            </div>
            <div className="mt-3 space-y-2 rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
              <h3 className="text-sm font-black text-slate-900">【Google 帳戶資料的使用】</h3>
              <p>
                當你選擇以 Google 帳戶登入本平台時，我們會透過 Google 登入服務接收你的 Google 帳戶名稱、電郵地址及頭像相片。我們使用這些資料的目的僅限於：建立及識別你的日日寵帳戶、進行登入驗證及帳戶保安、以及寄出與你帳戶及個案有關的必要系統通知。
              </p>
              <p>
                我們不會將你的 Google 帳戶資料出售、出租或分享予第三方作推廣或廣告用途，亦不會用於建立廣告檔案或信貸評估。相關資料經加密連線傳輸並儲存於我們的雲端資料庫（Supabase），只有授權管理人員可因維運及保安需要存取。
              </p>
              <p>
                當你註銷帳戶後，我們會刪除你的帳戶資料（包括由 Google 接收的資料）；你亦可隨時透過{" "}
                <a href="mailto:info@daydaypethk.com" className="font-black text-emerald-700 underline">
                  info@daydaypethk.com
                </a>{" "}
                要求查閱、更正或刪除相關資料，我們會在合理時間內依法處理。
              </p>
              <p>
                本平台對 Google 帳戶資料的使用，遵守 Google API Services User Data Policy（包括其 Limited Use 要求）。
              </p>
            </div>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-black text-slate-900">2. 敏感文件、公開商戶資料與私隱保護措施</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li><strong>商戶認領證明文件</strong>（如商業登記證副本）僅儲存於加密私人儲存桶，只供管理員核實身份，絕不公開顯示。</li>
              <li><strong>未認領商戶公開資料與下架權利</strong>：本平台指南地圖及 Call 車・上門服務所列之未認領商戶基本資訊整理自公開來源。商戶負責人可隨時聯絡我們核實身份並要求免費認領、更正資料、更換／刪除相片，或要求將該商戶資料立即下架；核實下架後我們會作後台紀錄，不會再次自動匯入。</li>
              <li><strong>毛孩護照晶片／腳環號碼</strong>僅供會員本人私人備忘，不會公開或提供第三方查詢。</li>
              <li><strong>走失尋寵防騙保護</strong>：報料人可選擇隱藏聯絡電話，點擊聯絡掣先可聯絡，地圖亦僅顯示大概範圍，保障毛孩家長免受滋擾。</li>
            </ul>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-black text-slate-900">3. Cookies、網站分析與定位數據</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li><strong>Cookies 與分析</strong>：本平台使用必要 Cookies 維持登入狀態及安全防護，並可能使用匿名流量分析以了解頁面瀏覽量及改善載入效能。你可隨時透過瀏覽器設定管理或停用 Cookies。</li>
              <li><strong>定位數據</strong>：僅在你主動授權及點選「搜尋附近」或於 SOS 地圖落針時讀取一次座標，以協助顯示附近診所、公園或走失地點；本平台不會於背景持續追蹤你的實時行蹤。</li>
            </ul>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-black text-slate-900">4. 付款處理、資料保留期限與推廣訊息</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li><strong>付款處理</strong>：商戶推廣月費經香港銀行轉數快（FPS）轉帳繳付，本平台不收集亦不儲存任何信用卡號碼或網上銀行密碼；轉帳截圖只供核對收款及發出收據。</li>
              <li><strong>資料保留期限</strong>：會員帳戶及毛孩護照資料會保留至你自行刪除或申請註銷帳戶；商戶認領證明文件於審核完成後只作防冒認合規留底，你可隨時要求刪除；系統通知記錄一般定期清理。</li>
              <li><strong>直銷與推廣訊息</strong>：我們只會就你主動使用的服務寄出必要系統通知電郵（如個案上架、新目擊回報、認領批核）。未經你明確同意，我們不會向你發送促銷訊息；你亦隨時可透過電郵或 WhatsApp 要求停止接收任何非必要通知。</li>
            </ul>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-black text-slate-900">5. 第三方雲端服務及聯絡方式</h2>
            <p>
              我們不會出售或出租你的個人資料予第三方。平台使用 Supabase（資料庫及身份驗證）、Vercel（網站託管）及 Resend（系統通知電郵）維持運作，所有連線均經 HTTPS 加密傳輸。
            </p>
            <p>
              如欲查閱、更正或刪除個人資料，歡迎聯絡 hkmamishop：
              <br />
              ✉️ 電郵：
              <a href="mailto:info@daydaypethk.com" className="font-black text-emerald-700 underline">
                info@daydaypethk.com
              </a>
              <br />
              💬 WhatsApp：
              <a href="https://wa.me/85293597785" target="_blank" rel="noopener noreferrer" className="font-black text-emerald-700 underline">
                +852 9359 7785
              </a>
            </p>
          </section>
        </article>
      </main>

      <SiteFooter />
    </div>
  );
}
