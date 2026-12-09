"use client";

export type PlaceEventType =
  | "view"
  | "call"
  | "navigate"
  | "website"
  | "booking"
  | "whatsapp_order"
  | "shop_click";

export function trackGuidePlaceEvent(placeId: string, eventType: PlaceEventType) {
  if (!placeId) return;
  try {
    void fetch(`/api/guide-places/${encodeURIComponent(placeId)}/track`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventType }),
      keepalive: true,
    });
  } catch {
    // Non-blocking analytics
  }
}
