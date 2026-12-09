import type { Metadata } from "next";

import ServicesPageClient from "@/app/services/ServicesPageClient";

export const metadata: Metadata = {
  title: "寵物保險・Call車・上門服務｜日日寵 DayDayPet",
  description:
    "集中比較及預約香港非實體門市寵物服務：寵物保險、寵物 Call 車及專車接送、上門保姆及遛狗、上門美容及訓練、寵物移民代辦等。",
};

export default function ServicesPage() {
  return <ServicesPageClient />;
}
