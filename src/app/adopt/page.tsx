import type { Metadata } from "next";
import { Suspense } from "react";

import AdoptPageClient from "@/app/adopt/AdoptPageClient";

export const metadata: Metadata = {
  title: "香港寵物領養牆｜日日寵 DayDayPet",
  description:
    "瀏覽香港動保機構及義工待領養毛孩，支援直連機構官方領養網頁及平台發佈領養資訊。領養代替購買，給毛孩一個溫暖的家。",
};

export default function AdoptPage() {
  return (
    <Suspense fallback={null}>
      <AdoptPageClient />
    </Suspense>
  );
}
