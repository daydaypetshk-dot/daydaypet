import Link from "next/link";

import HomePageClient from "@/components/HomePageClient";

const MAIN_SECTIONS = [
  { href: "/?mode=sos", label: "🚨 SOS 尋寵地圖", desc: "即時香港走失、目擊及拾獲毛孩定位與協尋" },
  { href: "/?mode=life", label: "🐾 寵物指南", desc: "24 小時急症獸醫、珍禽異獸診所、寵物公園及友善餐廳" },
  { href: "/services", label: "🚗 服務專區", desc: "寵物保險、Call 車、上門服務、寵物課程、傳心及網店" },
  { href: "/adopt", label: "❤️ 領養牆", desc: "本地待領養貓狗及義工機構領養資訊" },
  { href: "/shop", label: "🛍️ 寵物市集", desc: "精選商戶產品、免費試食試用區、優惠券及二手用品" },
];

const POPULAR_GUIDE_LINKS = [
  { href: "/?mode=life&category=%E7%8D%B8%E9%86%AB", label: "🩺 獸醫及 24 小時急症" },
  { href: "/?mode=life&category=%E5%AF%B5%E7%89%A9%E5%85%AC%E5%9C%92", label: "🌳 香港寵物公園" },
  { href: "/?mode=life&category=%E5%AF%B5%E7%89%A9%E9%A4%90%E5%BB%B3", label: "🍴 寵物友善餐廳" },
  { href: "/?mode=life&category=%E5%AF%B5%E7%89%A9%E7%BE%8E%E5%AE%B9", label: "✂️ 寵物美容" },
  { href: "/?mode=life&category=%E5%AF%B5%E7%89%A9%E5%BA%97", label: "🛒 寵物用品店" },
  { href: "/articles", label: "📚 寵物小知識" },
  { href: "/breeds", label: "📖 寵物圖鑑" },
  { href: "/reunited", label: "🎉 已尋回個案" },
];

export default function HomePage() {
  return (
    <div className="w-full">
      <HomePageClient />

      {/* Server-rendered overview & direct links below the interactive map for instant access and SEO */}
      <section
        aria-label="日日寵平台導覽"
        className="border-t border-slate-200 bg-white px-4 pb-24 pt-8 text-slate-900 sm:px-6 md:pb-12"
      >
        <div className="mx-auto max-w-6xl space-y-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="max-w-2xl">
              <h1 className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl">
                日日寵 DayDayPet — 香港走失寵物即時協尋地圖及全港寵物指南
              </h1>
              <p className="mt-2 text-sm font-medium leading-relaxed text-slate-600 sm:text-base">
                集合全港 SOS 走失尋寵地圖、24 小時急症獸醫、珍禽異獸診所、寵物公園、寵物服務、領養牆及寵物市集，幫香港毛孩家長第一時間搵返毛孩及發掘附近寵物設施。
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/?openReport=lost"
                className="inline-flex min-h-[48px] items-center justify-center rounded-2xl bg-red-600 px-5 py-3 text-sm font-black text-white shadow-sm transition hover:bg-red-700 sm:text-base"
              >
                🚨 即刻報失／整海報
              </Link>
              <Link
                href="/sos/match"
                className="inline-flex min-h-[48px] items-center justify-center rounded-2xl border border-orange-300 bg-orange-50 px-5 py-3 text-sm font-black text-orange-900 transition hover:bg-orange-100 sm:text-base"
              >
                📷 相片配對
              </Link>
            </div>
          </div>

          <nav aria-label="五大板塊" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {MAIN_SECTIONS.map((sec) => (
              <Link
                key={sec.href}
                href={sec.href}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 transition hover:border-orange-300 hover:bg-orange-50/40"
              >
                <div className="text-sm font-black text-slate-900">{sec.label}</div>
                <p className="mt-1 text-xs font-medium leading-relaxed text-slate-600">{sec.desc}</p>
              </Link>
            ))}
          </nav>

          <div>
            <div className="mb-2 text-xs font-black text-slate-500">熱門指南分類與專頁</div>
            <div className="flex flex-wrap gap-2">
              {POPULAR_GUIDE_LINKS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="inline-flex min-h-[40px] items-center rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 sm:text-sm"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 pt-4 text-xs font-semibold text-slate-500">
            <span>© 2026 日日寵 DayDayPet</span>
            <Link href="/privacy" className="underline underline-offset-2 hover:text-slate-800">
              私隱政策
            </Link>
            <Link href="/terms" className="underline underline-offset-2 hover:text-slate-800">
              使用條款
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
