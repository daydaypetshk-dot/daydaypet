import type { Metadata } from "next";

import AgencyPortalClient from "./AgencyPortalClient";

export const metadata: Metadata = {
  title: "🏛️ 領養機構管理後台｜日日寵 DayDayPet",
  description: "領養機構專屬工具：免費上架及管理待領養動物資料，領養後可即時標記下架。",
};

export default function AgencyPortalPage() {
  return <AgencyPortalClient />;
}
