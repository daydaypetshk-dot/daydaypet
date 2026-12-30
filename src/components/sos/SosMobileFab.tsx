"use client";

import Link from "next/link";
import { useState } from "react";

type SosMobileFabProps = {
  onOpenLostReport?: () => void;
  onOpenFoundReport?: () => void;
  /** Offset from bottom (default avoids bottom drawer, legend button & map zoom controls) */
  bottomClassName?: string;
};

export default function SosMobileFab({
  onOpenLostReport,
  onOpenFoundReport,
  bottomClassName = "bottom-[138px]",
}: SosMobileFabProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className={`fixed right-4 z-[1420] md:hidden ${bottomClassName}`}>
      {open ? (
        <div
          className="fixed inset-0 z-[-1] bg-black/25 backdrop-blur-[1px]"
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      {open ? (
        <div className="mb-3 flex w-[230px] flex-col gap-2 rounded-3xl border border-slate-200 bg-white p-2.5 shadow-2xl">
          {onOpenLostReport ? (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenLostReport();
              }}
              className="flex min-h-[46px] w-full items-center gap-2 rounded-2xl bg-red-600 px-3.5 py-2.5 text-left text-sm font-black text-white shadow-sm active:bg-red-700"
            >
              <span>🚨</span>
              <span>我走失咗毛孩</span>
            </button>
          ) : (
            <Link
              href="/?openReport=lost"
              onClick={() => setOpen(false)}
              className="flex min-h-[46px] w-full items-center gap-2 rounded-2xl bg-red-600 px-3.5 py-2.5 text-left text-sm font-black text-white shadow-sm"
            >
              <span>🚨</span>
              <span>我走失咗毛孩</span>
            </Link>
          )}

          {onOpenFoundReport ? (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenFoundReport();
              }}
              className="flex min-h-[46px] w-full items-center gap-2 rounded-2xl bg-emerald-600 px-3.5 py-2.5 text-left text-sm font-black text-white shadow-sm active:bg-emerald-700"
            >
              <span>👀</span>
              <span>我見到／拾獲毛孩</span>
            </button>
          ) : (
            <Link
              href="/?openReport=found"
              onClick={() => setOpen(false)}
              className="flex min-h-[46px] w-full items-center gap-2 rounded-2xl bg-emerald-600 px-3.5 py-2.5 text-left text-sm font-black text-white shadow-sm"
            >
              <span>👀</span>
              <span>我見到／拾獲毛孩</span>
            </Link>
          )}

          <Link
            href="/sos/match"
            onClick={() => setOpen(false)}
            className="flex min-h-[46px] w-full items-center gap-2 rounded-2xl bg-orange-500 px-3.5 py-2.5 text-left text-sm font-black text-white shadow-sm"
          >
            <span>📷</span>
            <span>相片配對</span>
          </Link>
        </div>
      ) : null}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={open ? "關閉快捷報料選單" : "開啟快捷尋寵選單"}
          className="inline-flex h-12 items-center gap-1.5 rounded-full bg-red-600 px-4 text-sm font-black text-white shadow-xl ring-2 ring-white transition active:scale-95"
        >
          <span className="text-base leading-none">{open ? "✕" : "🚨"}</span>
          <span>{open ? "收起" : "報料／配對"}</span>
        </button>
      </div>
    </div>
  );
}
