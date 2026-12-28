import type { Metadata } from "next";

import ServicesPageClient from "@/app/services/ServicesPageClient";

export const metadata: Metadata = {
  title: "保險/Call車/上門/網店｜日日寵 DayDayPet",
  description:
    "集中比較及預約香港非實體門市寵物服務及網店：寵物保險、寵物 Call 車、上門保姆、上門美容訓練、寵物移民、寵物課程、寵物傳心及網上寵物店。",
};

export default function ServicesPage() {
  return <ServicesPageClient />;
}
