import type { Metadata } from "next";

import AgencyPortalClient from "./AgencyPortalClient";

export const metadata: Metadata = {
  title: "🏛️ 領養機構管理後台｜日日寵 DayDayPet",
  description: "領養機構專屬工具：上架待領養動物、審核實名領養與暫托申請表、管理領養後跟進提醒。",
};

export default function AgencyPortalPage() {
  return <AgencyPortalClient />;
}
