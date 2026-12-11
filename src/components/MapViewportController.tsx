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
    const applyBounds = (animate: boolean) => {
      map.invalidateSize();
      map.fitBounds(bounds, {
        paddingTopLeft: boundsPaddingTopLeft ?? [16, 105],
        paddingBottomRight: boundsPaddingBottomRight ?? [16, 260],
        animate,
        duration: animate ? 0.45 : 0,
      });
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
    const safeZoom = typeof zoom === "number" && !Number.isNaN(zoom) ? zoom : 16;
    map.flyTo([lat, lng], safeZoom, {
      animate: true,
      duration: 0.8,
    });
  }, [bounds, center, map, zoom]);

  return null;
}
