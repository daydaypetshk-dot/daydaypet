import type { Metadata } from "next";

import ReunitedWallClient from "./ReunitedWallClient";

export const metadata: Metadata = {
  title: "🎉 已尋回故事牆｜日日寵 DayDayPet",
  description:
    "見證香港走失毛孩平安回家嘅每一個重聚好消息，多謝各位街坊同熱心義工幫手轉發同提供目擊線索。",
};

export default function ReunitedWallPage() {
  return <ReunitedWallClient />;
}
