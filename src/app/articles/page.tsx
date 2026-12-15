import type { Metadata } from "next";

import ArticlesListClient from "./ArticlesListClient";

export const metadata: Metadata = {
  title: "📚 寵物小知識專欄｜日日寵 DayDayPet",
  description:
    "整理寵物食譜、寵物急救、日常護理、行為訓練、健康知識、新手小貼士、季節護理、領養日、毛孩冷知識及寵物頻道推介等實用資訊。",
};

export default function ArticlesPage() {
  return <ArticlesListClient />;
}
