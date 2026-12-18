import { Suspense } from "react";
import MessagesClient from "./MessagesClient";

export const metadata = {
  title: "站內訊息｜日日寵 DayDayPet",
  description: "日日寵站內安全私訊，保障買賣雙方、領養發佈人、商戶及尋寵主人私隱。",
};

export default function MessagesPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center text-base font-bold text-slate-500">載入站內訊息中…</div>}>
      <MessagesClient />
    </Suspense>
  );
}
