import type { Metadata } from "next";
import { Suspense } from "react";

import ShopPageClient from "@/app/shop/ShopPageClient";

export const metadata: Metadata = {
  title: "日日寵寵物市集 E-Shop｜日日寵 DayDayPet",
  description:
    "瀏覽香港認證寵物商戶精選商品、體檢及美容服務套餐、日日寵會員獨家優惠，詳情頁聯絡商戶落單或前往商戶網店。",
};

export default function ShopPage() {
  return (
    <Suspense fallback={null}>
      <ShopPageClient />
    </Suspense>
  );
}
