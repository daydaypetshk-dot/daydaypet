"use client";

import { useEffect } from "react";
import { useMap } from "react-leaflet";

type MapViewportControllerProps = {
  center: [number, number] | null;
  zoom?: number;
  bounds?: [[number, number], [number, number]] | null;
  boundsNonce?: number;
  boundsPaddingTopLeft?: [number, number];
  boundsPaddingBottomRight?: [number, number];
};

export default function MapViewportController({
  center,
  zoom = 16,
  bounds = null,
  boundsNonce = 0,
  boundsPaddingTopLeft,
  boundsPaddingBottomRight,
}: MapViewportControllerProps) {
  const map = useMap();

  useEffect(() => {
    if (!bounds) return;
    const validBounds =
      Array.isArray(bounds) &&
      bounds.length === 2 &&
      bounds.every(
        (pt) =>
          Array.isArray(pt) &&
          pt.length === 2 &&
          Number.isFinite(pt[0]) &&
          Number.isFinite(pt[1]),
      );
    if (!validBounds) return;
    const applyBounds = (animate: boolean) => {
      try {
        map.invalidateSize();
        const size = map.getSize();
        if (!size || size.x < 40 || size.y < 40) return;
        const padTop = Math.min(boundsPaddingTopLeft?.[1] ?? 105, Math.floor(size.y * 0.25));
        const padBottom = Math.min(boundsPaddingBottomRight?.[1] ?? 260, Math.floor(size.y * 0.35));
        map.fitBounds(bounds, {
          paddingTopLeft: [boundsPaddingTopLeft?.[0] ?? 16, padTop],
          paddingBottomRight: [boundsPaddingBottomRight?.[0] ?? 16, padBottom],
          animate,
          duration: animate ? 0.45 : 0,
        });
      } catch (err) {
        console.warn("fitBounds skipped:", err);
      }
    };
    applyBounds(true);
    const timer = window.setTimeout(() => applyBounds(false), 180);
    return () => window.clearTimeout(timer);
  }, [bounds, boundsNonce, boundsPaddingBottomRight, boundsPaddingTopLeft, map]);

  useEffect(() => {
    if (bounds) return;
    if (!center) return;
    if (!Array.isArray(center) || center.length < 2) return;
    const isValidLatLng = (lat: unknown, lng: unknown) =>
      typeof lat === "number" && typeof lng === "number" && !Number.isNaN(lat) && !Number.isNaN(lng);
    const lat = center[0];
    const lng = center[1];
    if (!isValidLatLng(lat, lng)) {
      console.warn("跳過無效定位", center);
      return;
    }
    const safeZoom = typeof zoom === "number" && Number.isFinite(zoom) ? zoom : 16;
    try {
      const size = map.getSize();
      if (!size || size.x < 40 || size.y < 40) {
        map.setView([lat, lng], safeZoom, { animate: false });
      } else {
        map.flyTo([lat, lng], safeZoom, {
          animate: true,
          duration: 0.8,
        });
      }
    } catch (err) {
      console.warn("flyTo skipped:", err);
    }
  }, [bounds, center, map, zoom]);

  return null;
}
