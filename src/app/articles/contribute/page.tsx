import type { Metadata } from "next";

import ContributeArticleClient from "./ContributeArticleClient";

export const metadata: Metadata = {
  title: "✍️ 寵物小知識撰稿專區｜日日寵 DayDayPet",
  description: "專欄撰稿員提交寵物小知識草稿專區（提交後由管理員審批發佈）。",
  robots: { index: false, follow: false },
};

export default function ContributeArticlePage() {
  return <ContributeArticleClient />;
}
