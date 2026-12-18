"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

type Props = {
  src: string;
  alt: string;
  caption?: string;
  variant?: "body" | "cover";
};

export default function ArticleZoomableImage({ src, alt, caption, variant = "body" }: Props) {
  const [open, setOpen] = useState(false);
  const [scale, setScale] = useState(1);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const handleOpen = () => {
    setScale(1);
    setOpen(true);
  };

  if (loadFailed) {
    if (variant === "cover") {
      return (
        <div className="flex aspect-[16/9] max-h-[360px] w-full items-center justify-center bg-gradient-to-br from-emerald-50 to-amber-50 text-5xl">
          📚
        </div>
      );
    }
    return null;
  }

  return (
    <>
      <figure
        className={
          variant === "cover"
            ? "overflow-hidden bg-slate-100"
            : "my-5 overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-50/70"
        }
      >
        <button
          type="button"
          onClick={handleOpen}
          className="group relative block w-full cursor-zoom-in text-left focus:outline-none focus:ring-2 focus:ring-emerald-500"
          aria-label={`放大檢視圖片：${alt}`}
        >
          <img
            src={src}
            alt={alt}
            referrerPolicy="no-referrer"
            onError={() => setLoadFailed(true)}
            className={
              variant === "cover"
                ? "max-h-[420px] w-full bg-slate-100 object-cover transition duration-200 group-hover:opacity-95"
                : "mx-auto max-h-[680px] w-full bg-slate-50 object-contain transition duration-200 group-hover:opacity-95"
            }
            loading={variant === "cover" ? "eager" : "lazy"}
          />
          <span className="pointer-events-none absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full bg-slate-900/80 px-3 py-1.5 text-xs font-black text-white shadow-md backdrop-blur-sm transition group-hover:bg-slate-900">
            🔍 點擊放大檢視
          </span>
        </button>
        {caption ? (
          <figcaption className="px-4 py-2 text-center text-sm font-medium text-slate-500">
            {caption}
          </figcaption>
        ) : null}
      </figure>

      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              className="fixed inset-0 z-[9999] flex flex-col bg-slate-950/92 backdrop-blur-sm"
              onClick={() => setOpen(false)}
            >
              {/* Top Controls */}
              <div
                className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-slate-950/90 px-4 py-3 text-white"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setScale((s) => Math.max(1, Number((s - 0.5).toFixed(1))))}
                    disabled={scale <= 1}
                    className="min-h-[44px] rounded-xl bg-white/15 px-3.5 py-2 text-sm font-black text-white hover:bg-white/25 disabled:opacity-40"
                  >
                    － 縮小
                  </button>
                  <span className="min-w-[54px] text-center text-sm font-black text-white/90">
                    {Math.round(scale * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setScale((s) => Math.min(2.5, Number((s + 0.5).toFixed(1))))}
                    disabled={scale >= 2.5}
                    className="min-h-[44px] rounded-xl bg-white/15 px-3.5 py-2 text-sm font-black text-white hover:bg-white/25 disabled:opacity-40"
                  >
                    ＋ 放大
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="min-h-[44px] shrink-0 whitespace-nowrap rounded-xl bg-white px-4 py-2 text-sm font-black text-slate-900 hover:bg-slate-100"
                >
                  ✕ 關閉
                </button>
              </div>

              {/* Scrollable Zoomable Image Area */}
              <div
                className="flex-1 overflow-auto p-4 sm:p-6"
                onClick={() => setOpen(false)}
              >
                <div className="flex min-h-full items-center justify-center">
                  <img
                    src={src}
                    alt={alt}
                    onClick={(e) => {
                      e.stopPropagation();
                      setScale((s) => (s >= 2 ? 1 : Number((s + 0.5).toFixed(1))));
                    }}
                    style={{
                      width: scale === 1 ? "auto" : `${Math.round(scale * 100)}%`,
                      maxWidth: scale === 1 ? "100%" : "none",
                      maxHeight: scale === 1 ? "calc(100svh - 110px)" : "none",
                    }}
                    className="cursor-zoom-in rounded-xl shadow-2xl transition-all duration-150"
                  />
                </div>
              </div>

              {caption ? (
                <div
                  className="shrink-0 bg-slate-950/90 px-4 py-2.5 text-center text-sm font-medium text-white/85"
                  onClick={(e) => e.stopPropagation()}
                >
                  {caption}
                </div>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
