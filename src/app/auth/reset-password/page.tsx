import type { Metadata } from "next";
import { Suspense } from "react";

import ResetPasswordClient from "./ResetPasswordClient";

export const metadata: Metadata = {
  title: "設定新密碼｜日日寵 DayDayPet",
  robots: { index: false, follow: false },
};

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#FFFDF9] p-6 text-sm font-bold text-slate-600">
          載入中...
        </div>
      }
    >
      <ResetPasswordClient />
    </Suspense>
  );
}
