import type { Metadata } from "next";

import SosPhotoMatchClient from "@/components/sos/SosPhotoMatchClient";

export const metadata: Metadata = {
  title: "尋寵相片疑似配對｜日日寵 DayDayPet",
  description:
    "上載一張毛孩相片，即時比對日日寵尋寵地圖未結案個案相片特徵，幫你縮窄搜尋範圍。",
};

export default function SosPhotoMatchPage() {
  return <SosPhotoMatchClient />;
}
