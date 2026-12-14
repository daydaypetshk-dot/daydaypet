import type { Metadata } from "next";

import CouponsPageClient from "./CouponsPageClient";

export const metadata: Metadata = {
  title: "🎟️ 寵物商戶優惠券專區｜日日寵 DayDayPet",
  description: "免費領取香港寵物店、美容、獸醫診所及酒店專屬優惠券，到店出示優惠碼即享優惠。",
};

export default function CouponsPage() {
  return <CouponsPageClient />;
}
