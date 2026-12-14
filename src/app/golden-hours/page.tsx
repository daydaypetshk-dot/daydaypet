import type { Metadata } from "next";

import GoldenHoursPageClient from "./GoldenHoursPageClient";

export const metadata: Metadata = {
  title: "⏱️ 寵物走失黃金時間行動清單（分 8 種物種）｜日日寵 DayDayPet",
  description:
    "毋須報案即可查閱：按狗、貓、雀、兔、倉鼠、龜、蜥蜴等物種分類嘅頭 1 小時及頭 24 小時走失尋寵行動清單。",
};

export default function GoldenHoursPage() {
  return <GoldenHoursPageClient />;
}
