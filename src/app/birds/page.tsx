import type { Metadata } from "next";

import BirdGuideClient from "./BirdGuideClient";

export const metadata: Metadata = {
  title: "🦜 香港常見寵物雀種圖鑑｜日日寵 DayDayPet 雀友專區",
  description:
    "香港常見寵物鸚鵡與文鳥辨認圖鑑，涵蓋虎皮阿蘇、玄鳳、愛情鳥、小太陽、和尚、灰機等外觀特徵、飲食禁忌與拾獲應急處理。",
};

export default function BirdGuidePage() {
  return <BirdGuideClient />;
}
