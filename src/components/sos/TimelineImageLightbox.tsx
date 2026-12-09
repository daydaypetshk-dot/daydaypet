"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import PhotoWatermarkOverlay from "@/components/PhotoWatermarkOverlay";

type TimelineImageLightboxProps = {
  src: string;
  onClose: () => void;
};

/**
 * Fullscreen interactive zoom-and-pan lightbox for sighting timeline photos.
 */
export default function TimelineImageLightbox({ src, onClose }: TimelineImageLightboxProps) {
  const dragStateRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const zoomOut = useCallback(() => {
    setScale((prev) => {
      const next = Math.max(1, Number((prev - 0.5).toFixed(2)));
      if (next <= 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  }, []);

  const zoomIn = useCallback(() => {
    setScale((prev) => Math.min(6, Number((prev + 0.5).toFixed(2))));
  }, []);

  const resetTransform = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setIsDragging(false);
    dragStateRef.current.pointerId = null;
  }, []);

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (scale <= 1) return;
      event.preventDefault();
      event.stopPropagation();
      dragStateRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originX: offset.x,
        originY: offset.y,
      };
      setIsDragging(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    [offset.x, offset.y, scale],
  );

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragStateRef.current;
      if (!isDragging || drag.pointerId !== event.pointerId) return;
      event.preventDefault();
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      setOffset({
        x: drag.originX + dx,
        y: drag.originY + dy,
      });
    },
    [isDragging],
  );

  const finishDrag = useCallback((event?: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (event && drag.pointerId === event.pointerId && event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragStateRef.current.pointerId = null;
    setIsDragging(false);
  }, []);

  const handleWheel = useCallback((event: React.WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    setScale((prev) => {
      const delta = event.deltaY < 0 ? 0.2 : -0.2;
      const next = Math.max(1, Math.min(6, Number((prev + delta).toFixed(2))));
      if (next <= 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 999999,
        backgroundColor: "rgba(0, 0, 0, 0.95)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="關閉放大相片"
        className="flex h-14 w-14 items-center justify-center rounded-full bg-black/70 text-2xl font-black text-white shadow-2xl ring-1 ring-white/20 transition hover:bg-black/85 sm:h-16 sm:w-16"
        style={{
          position: "absolute",
          top: "24px",
          right: "24px",
          zIndex: 1000002,
          cursor: "pointer",
        }}
      >
        X
      </button>

      <div className="flex h-full w-full items-center justify-center" onClick={(e) => e.stopPropagation()}>
        <div
          className="relative flex h-full w-full items-center justify-center overflow-hidden"
          style={{
            paddingTop: "88px",
            paddingBottom: "120px",
            paddingLeft: "8px",
            paddingRight: "8px",
          }}
        >
          <div
            className="flex h-full w-full items-center justify-center overflow-hidden"
            onWheel={handleWheel}
          >
            <div
              className={[
                "relative inline-flex max-h-full max-w-full items-center justify-center transition-transform duration-150",
                scale > 1 ? (isDragging ? "cursor-grabbing" : "cursor-grab") : "cursor-zoom-in",
              ].join(" ")}
              onClick={(event) => event.stopPropagation()}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishDrag}
              onPointerCancel={finishDrag}
              style={{
                transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
                transformOrigin: "center center",
              }}
            >
              <img
                src={src}
                alt="目擊現場相片全圖"
                className="block max-h-full max-w-full select-none object-contain"
                draggable={false}
              />
              <PhotoWatermarkOverlay />
            </div>
          </div>
          <div
            className="pointer-events-none"
            style={{
              position: "absolute",
              bottom: "40px",
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 1000002,
              backgroundColor: "rgba(255, 255, 255, 0.15)",
              backdropFilter: "blur(4px)",
              padding: "8px 16px",
              borderRadius: "9999px",
              display: "flex",
              gap: "16px",
              alignItems: "center",
            }}
          >
            <div className="pointer-events-auto flex items-center gap-3">
              <button
                type="button"
                onClick={zoomOut}
                className="flex h-12 w-12 items-center justify-center rounded-full bg-white/12 text-2xl font-black text-white transition hover:bg-white/20"
                aria-label="縮小圖片"
              >
                -
              </button>
              <button
                type="button"
                onClick={resetTransform}
                className="flex h-12 min-w-[6.5rem] items-center justify-center rounded-full bg-white/12 px-4 text-base font-black text-white transition hover:bg-white/20"
                aria-label="重設圖片位置與縮放"
              >
                🔄 重設
              </button>
              <button
                type="button"
                onClick={zoomIn}
                className="flex h-12 w-12 items-center justify-center rounded-full bg-white/12 text-2xl font-black text-white transition hover:bg-white/20"
                aria-label="放大圖片"
              >
                +
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
