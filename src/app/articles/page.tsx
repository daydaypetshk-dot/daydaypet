import type { Metadata } from "next";

import ArticlesListClient from "./ArticlesListClient";

export const metadata: Metadata = {
  title: "📚 寵物小知識專欄｜日日寵 DayDayPet",
  description: "香港毛孩家長必讀：貓狗雀鳥日常護理、飲食健康、急救常識及帶寵攻略。",
};

export default function ArticlesPage() {
  return <ArticlesListClient />;
}
