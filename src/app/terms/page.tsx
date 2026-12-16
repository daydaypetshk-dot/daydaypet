import type { Metadata } from "next";

import { SiteFooter } from "@/components/SiteFooterNotice";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";

export const metadata: Metadata = {
  title: "使用條款｜日日寵 DayDayPet",
  description: "日日寵 DayDayPet（hkmamishop）平台使用條款、商戶訂閱及退款規則、優惠券規則及免責聲明。",
};

export default function TermsPage() {
  return (
    <div className="min-h-[100svh] bg-slate-50 text-slate-900">
      <UnifiedSiteHeader />

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <article className="space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
          <div>
            <h1 className="text-2xl font-black text-slate-900 sm:text-3xl">使用條款（Terms of Use）</h1>
            <p className="mt-1.5 text-xs font-semibold text-slate-500">
              最後更新日期：2026 年 12 月 · 營運公司：hkmamishop（屯門澤豐花園商場地庫 LG30 號舖）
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
              本平台「寵物圖鑑」、「寵物小知識專欄」、「走失黃金時間清單」及任何用戶分享所載之飲食、照顧、健康及應急處理內容，僅供一般資訊參考，並不構成專業獸醫診斷、治療或醫療建議。如寵物出現不適、受傷或疑似誤食禁忌物品，請立即諮詢香港註冊獸醫或前往 24 小時獸醫醫院求診。
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-black text-slate-900">3. 商戶訂閱月費、生效、取消與退款規則</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong>收費方式與生效時間</strong>：商戶可自由選擇免費認證方案，或按月訂閱 Pro 專業商戶版（HK$198／月）及精選置頂推廣版（HK$398／月），毋須綁定年約，亦不對商戶商品交易抽佣。款項經轉數快（FPS）直接繳付予 hkmamishop，核實付款截圖後一般於 <strong>1 個工作天內開通生效</strong>（有效期由開通日起計 30 日），並發出電子收據。
              </li>
              <li>
                <strong>續期與取消</strong>：本平台不設自動扣款；商戶可於到期前自由決定是否續費。如選擇不續費，方案到期後將自動轉回免費認證方案，店舖基本檔案及首 5 件產品將繼續保留，不會產生任何違約費。
              </li>
              <li>
                <strong>退款政策</strong>：由於推廣曝光及功能屬數碼即時開通服務，已開通生效之當月月費一般不設退款。如因本平台系統故障導致付費功能連續中斷超過 24 小時，我們將按受影響日數免費順延有效期；如屬重複誤轉款項，請於 7 日內聯絡我們核實退還。
              </li>
            </ul>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-black text-slate-900">4. 優惠券使用規則</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>所有優惠券均由相關認證商戶自行發佈，優惠內容、名額、有效期及使用條款（例如需預約、最低消費或每人限用次數）均由該商戶決定及負責解釋；日日寵平台僅提供資訊展示，不負責實際兌現。</li>
              <li>用戶領取優惠券後會獲得專屬優惠碼，須於有效期內到店向店員出示並完成使用；已使用或逾期之優惠碼不可重複使用或兌換現金。</li>
            </ul>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-black text-slate-900">5. 第三方商品、領養及指南／服務公開資料免責</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li><strong>領養牆與機構上架</strong>：本平台僅提供待領養動物資訊展示，不經手收集實名領養／暫托申請表；市民須直接聯絡負責領養機構或義工，嚴禁任何形式之動物買賣或變相收費。負責機構應定期更新資料，毛孩獲領養後應即時下架。</li>
              <li><strong>市集商品與二手轉贈</strong>：除上述商戶自願訂閱之平台推廣月費外，用戶與商戶或市民之間的商品買賣、免費試食領取及二手交收均由雙方直接進行，本平台不參與該等金錢交易、不抽佣，亦不對個別商品品質或交收作擔保。</li>
              <li><strong>公開整理之商戶資料與下架權利</strong>：未認領之指南商戶及上門／Call 車服務資料由公開來源整理，營業時間、地址及收費僅供參考。如商戶負責人發現資料錯誤、相片版權疑問或希望將資料下架，請透過 WhatsApp（9359 7785）或電郵（info@daydaypethk.com）聯絡我們，核實負責人身份後我們會立即處理更正、換相或下架，並作後台紀錄避免日後重複自動入庫。</li>
            </ul>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-slate-700">
            <h2 className="text-base font-black text-slate-900">6. 禁止行為與聯絡</h2>
            <p>
              用戶不得於本平台發佈虛假尋寵資訊、冒認商戶認領、進行動物買賣、散播詐騙連結或侵犯他人私隱。管理員有權隨時下架違規內容並終止相關帳戶權限。如有查詢，請電郵{" "}
              <a href="mailto:info@daydaypethk.com" className="font-black text-emerald-700 underline">
                info@daydaypethk.com
              </a>{" "}
              或 WhatsApp{" "}
              <a href="https://wa.me/85293597785" target="_blank" rel="noopener noreferrer" className="font-black text-emerald-700 underline">
                +852 9359 7785
              </a>
              。
            </p>
          </section>
        </article>
      </main>

      <SiteFooter />
    </div>
  );
}
