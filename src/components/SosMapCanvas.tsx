"use client";

import { useEffect, useMemo, useState } from "react";
import L from "leaflet";
import { Circle, MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import type { DivIcon } from "leaflet";

import MapClickCapture from "@/components/MapClickCapture";
import MapViewportController from "@/components/MapViewportController";

function parseLeafletCoordinate(value: unknown) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const parsed = parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export type SosMapCanvasProps = {
  center: [number, number] | null;
  zoom: number;
  className?: string;
  focusCenter: [number, number] | null;
  focusZoom?: number;
  focusBounds?: [[number, number], [number, number]] | null;
  focusBoundsNonce?: number;
  isPickLocationMode: boolean;
  onPick: (point: { lat: number; lng: number }) => void;
  cases: Array<{
    id: string;
    position: [number, number];
    enablePrivacy: boolean;
    pulseColor: "red" | "blue" | "green";
  }>;
  iconByCaseId: Map<string, DivIcon>;
  guidePlaces: Array<{
    id: string;
    position: [number, number];
    title: string;
    address: string;
    district: string;
    openingHours: string | null;
    imageUrl: string | null;
    categoryLabel: string;
    subcategoryLabel: string;
    featureBadges: string[];
  }>;
  guideIconByPlaceId: Map<string, DivIcon>;
  onMarkerClick: (id: string) => void;
  reportMarkerPosition: [number, number] | null;
  reportLocationIcon: DivIcon | null;
  myLocationPosition?: [number, number] | null;
  myLocationAccuracyMeters?: number | null;
  myLocationIcon?: DivIcon | null;
};

function buildSosClusterIcon(count: number): DivIcon {
  const size = count >= 50 ? 46 : count >= 10 ? 40 : 36;
  return L.divIcon({
    className: "sos-cluster-pin",
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:#dc2626;color:#ffffff;font-weight:900;font-size:13px;display:flex;align-items:center;justify-content:center;border:3px solid #ffffff;box-shadow:0 4px 14px rgba(220,38,38,0.45);">${count}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function SosClusterMarkers({
  cases,
  iconByCaseId,
  onMarkerClick,
}: {
  cases: SosMapCanvasProps["cases"];
  iconByCaseId: Map<string, DivIcon>;
  onMarkerClick: (id: string) => void;
}) {
  const map = useMap();
  const [zoom, setZoom] = useState<number>(() => {
    const z = map.getZoom();
    return Number.isFinite(z) ? z : 11;
  });

  useMapEvents({
    zoomend: () => {
      const z = map.getZoom();
      if (Number.isFinite(z)) setZoom(z);
    },
  });

  const safeZoom = Number.isFinite(zoom) ? zoom : 11;

  const clustered = useMemo(() => {
    const valid = cases
      .map((c) => {
        const lat = parseLeafletCoordinate(c.position?.[0]);
        const lng = parseLeafletCoordinate(c.position?.[1]);
        if (lat == null || lng == null) return null;
        return { item: c, lat, lng };
      })
      .filter((x): x is { item: SosMapCanvasProps["cases"][number]; lat: number; lng: number } => x !== null);

    if (safeZoom >= 14.5 || valid.length <= 1) {
      return valid.map((entry) => ({
        key: entry.item.id,
        count: 1,
        lat: entry.lat,
        lng: entry.lng,
        single: entry.item as SosMapCanvasProps["cases"][number] | null,
      }));
    }

    const cellSize = 0.024 / Math.pow(2, Math.max(0, safeZoom - 11));
    const buckets = new Map<
      string,
      { items: Array<{ item: SosMapCanvasProps["cases"][number]; lat: number; lng: number }>; sumLat: number; sumLng: number }
    >();

    for (const entry of valid) {
      const gx = Math.floor(entry.lat / cellSize);
      const gy = Math.floor(entry.lng / cellSize);
      const key = `${gx}:${gy}`;
      const existing = buckets.get(key);
      if (existing) {
        existing.items.push(entry);
        existing.sumLat += entry.lat;
        existing.sumLng += entry.lng;
      } else {
        buckets.set(key, { items: [entry], sumLat: entry.lat, sumLng: entry.lng });
      }
    }

    return Array.from(buckets.entries()).map(([key, bucket]) => ({
      key: bucket.items.length === 1 ? bucket.items[0].item.id : `sos-cluster:${key}:${bucket.items.length}`,
      count: bucket.items.length,
      lat: bucket.sumLat / bucket.items.length,
      lng: bucket.sumLng / bucket.items.length,
      single: bucket.items.length === 1 ? bucket.items[0].item : null,
    }));
  }, [cases, safeZoom]);

  return (
    <>
      {clustered.map((entry) => {
        if (!Number.isFinite(entry.lat) || !Number.isFinite(entry.lng)) return null;
        if (entry.single) {
          const c = entry.single;
          const markerIcon = iconByCaseId.get(c.id);
          return [
            <Circle
              key={`${c.id}:approx-range`}
              center={[entry.lat, entry.lng]}
              radius={300}
              pathOptions={{
                color: "#ef4444",
                opacity: 0.35,
                fillColor: "#ef4444",
                fillOpacity: 0.14,
                weight: 1.5,
              }}
              eventHandlers={{
                click: () => onMarkerClick(c.id),
              }}
            />,
            markerIcon ? (
              <Marker
                key={`${c.id}:marker`}
                position={[entry.lat, entry.lng]}
                icon={markerIcon}
                eventHandlers={{
                  click: () => onMarkerClick(c.id),
                }}
              />
            ) : null,
          ];
        }
        return (
          <Marker
            key={entry.key}
            position={[entry.lat, entry.lng]}
            icon={buildSosClusterIcon(entry.count)}
            eventHandlers={{
              click: () => {
                map.setView([entry.lat, entry.lng], Math.min(safeZoom + 2, 16), { animate: true });
              },
            }}
          />
        );
      })}
    </>
  );
}

function buildClusterIcon(count: number): DivIcon {
  const size = count >= 50 ? 44 : count >= 10 ? 38 : 34;
  return L.divIcon({
    className: "guide-cluster-pin",
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:#059669;color:#ffffff;font-weight:900;font-size:13px;display:flex;align-items:center;justify-content:center;border:3px solid #ffffff;box-shadow:0 4px 12px rgba(5,150,105,0.4);">${count}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function GuideClusterMarkers({
  guidePlaces,
  guideIconByPlaceId,
  onMarkerClick,
}: {
  guidePlaces: Array<{ id: string; position: [number, number] }>;
  guideIconByPlaceId: Map<string, DivIcon>;
  onMarkerClick: (id: string) => void;
}) {
  const map = useMap();
  const [zoom, setZoom] = useState<number>(() => {
    const z = map.getZoom();
    return Number.isFinite(z) ? z : 11;
  });

  useMapEvents({
    zoomend: () => {
      const z = map.getZoom();
      if (Number.isFinite(z)) setZoom(z);
    },
  });

  const safeZoom = Number.isFinite(zoom) ? zoom : 11;

  const clustered = useMemo(() => {
    const valid = guidePlaces
      .map((place) => {
        const lat = parseLeafletCoordinate(place.position?.[0]);
        const lng = parseLeafletCoordinate(place.position?.[1]);
        if (lat == null || lng == null) return null;
        return { id: place.id, lat, lng };
      })
      .filter((x): x is { id: string; lat: number; lng: number } => x !== null);

    if (safeZoom >= 15 || valid.length <= 12) {
      return valid.map((item) => ({
        key: item.id,
        count: 1,
        lat: item.lat,
        lng: item.lng,
        singleId: item.id,
      }));
    }

    const cellSize = 0.022 / Math.pow(2, Math.max(0, safeZoom - 11));
    const buckets = new Map<string, { items: Array<{ id: string; lat: number; lng: number }>; sumLat: number; sumLng: number }>();

    for (const item of valid) {
      const gx = Math.floor(item.lat / cellSize);
      const gy = Math.floor(item.lng / cellSize);
      const key = `${gx}:${gy}`;
      const existing = buckets.get(key);
      if (existing) {
        existing.items.push(item);
        existing.sumLat += item.lat;
        existing.sumLng += item.lng;
      } else {
        buckets.set(key, { items: [item], sumLat: item.lat, sumLng: item.lng });
      }
    }

    return Array.from(buckets.entries()).map(([key, bucket]) => ({
      key: bucket.items.length === 1 ? bucket.items[0].id : `cluster:${key}:${bucket.items.length}`,
      count: bucket.items.length,
      lat: bucket.sumLat / bucket.items.length,
      lng: bucket.sumLng / bucket.items.length,
      singleId: bucket.items.length === 1 ? bucket.items[0].id : null,
    }));
  }, [guidePlaces, safeZoom]);

  return (
    <>
      {clustered.map((entry) => {
        if (!Number.isFinite(entry.lat) || !Number.isFinite(entry.lng)) return null;
        if (entry.singleId) {
          const markerIcon = guideIconByPlaceId.get(entry.singleId);
          if (!markerIcon) return null;
          return (
            <Marker
              key={entry.singleId}
              position={[entry.lat, entry.lng]}
              icon={markerIcon}
              eventHandlers={{
                click: () => onMarkerClick(entry.singleId!),
              }}
            />
          );
        }
        return (
          <Marker
            key={entry.key}
            position={[entry.lat, entry.lng]}
            icon={buildClusterIcon(entry.count)}
            eventHandlers={{
              click: () => {
                map.setView([entry.lat, entry.lng], Math.min(safeZoom + 2, 16), { animate: true });
              },
            }}
          />
        );
      })}
    </>
  );
}

function MapMaxZoomSync({ maxZoom }: { maxZoom: number }) {
  const map = useMap();
  useEffect(() => {
    map.setMaxZoom(maxZoom);
    if (map.getZoom() > maxZoom) {
      map.setZoom(maxZoom);
    }
  }, [map, maxZoom]);
  return null;
}

export default function SosMapCanvas({
  center,
  zoom,
  className,
  focusCenter,
  focusZoom,
  focusBounds = null,
  focusBoundsNonce = 0,
  isPickLocationMode,
  onPick,
  cases,
  iconByCaseId,
  guidePlaces,
  guideIconByPlaceId,
  onMarkerClick,
  reportMarkerPosition,
  reportLocationIcon,
  myLocationPosition,
  myLocationAccuracyMeters,
  myLocationIcon,
}: SosMapCanvasProps) {
  const centerObj = center ? { lat: (center as any)[0], lng: (center as any)[1] } : null;
  if (!centerObj || centerObj.lat === undefined || centerObj.lng === undefined) {
    return (
      <div className={className ?? "h-full w-full"}>
        <div className="flex h-full w-full items-center justify-center rounded-2xl bg-slate-50 text-sm font-black text-slate-600">
          正在獲取定位...
        </div>
      </div>
    );
  }

  const centerLat = parseLeafletCoordinate(centerObj.lat);
  const centerLng = parseLeafletCoordinate(centerObj.lng);
  const safeCases = Array.isArray(cases) ? cases : [];
  const safeGuidePlaces = Array.isArray(guidePlaces) ? guidePlaces : [];
  const isSosMode = safeGuidePlaces.length === 0;
  const effectiveMaxZoom = isSosMode ? 17 : 19;
  const safeZoom = Math.min(Number.isFinite(zoom) ? zoom : 15, effectiveMaxZoom);
  const clampedFocusZoom =
    typeof focusZoom === "number" && Number.isFinite(focusZoom)
      ? Math.min(focusZoom, effectiveMaxZoom)
      : focusZoom;

  if (centerLat == null || centerLng == null) {
    return (
      <div className={className ?? "h-full w-full"}>
        <div className="flex h-full w-full items-center justify-center rounded-2xl bg-slate-50 text-sm font-black text-slate-600">
          正在獲取定位...
        </div>
      </div>
    );
  }

  return (
    <MapContainer
      center={[centerLat, centerLng]}
      zoom={safeZoom}
      minZoom={9}
      maxZoom={effectiveMaxZoom}
      zoomSnap={0.25}
      maxBounds={[[20.5, 112.0], [24.0, 116.5]]}
      maxBoundsViscosity={0.5}
      zoomControl={false}
      attributionControl={false}
      className={className ?? "h-full w-full"}
    >
      <MapMaxZoomSync maxZoom={effectiveMaxZoom} />
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={effectiveMaxZoom}
      />
      <MapViewportController
        center={focusCenter}
        zoom={clampedFocusZoom}
        bounds={focusBounds}
        boundsNonce={focusBoundsNonce}
      />
      <MapClickCapture enabled={isPickLocationMode} onPick={onPick} />

      <SosClusterMarkers
        cases={safeCases}
        iconByCaseId={iconByCaseId}
        onMarkerClick={onMarkerClick}
      />

      <GuideClusterMarkers
        guidePlaces={safeGuidePlaces}
        guideIconByPlaceId={guideIconByPlaceId}
        onMarkerClick={onMarkerClick}
      />

      {(() => {
        const lat = parseLeafletCoordinate(reportMarkerPosition?.[0]);
        const lng = parseLeafletCoordinate(reportMarkerPosition?.[1]);
        if (lat == null || lng == null || !reportLocationIcon) return null;
        return <Marker position={[lat, lng]} icon={reportLocationIcon} />;
      })()}

      {(() => {
        const lat = parseLeafletCoordinate(myLocationPosition?.[0]);
        const lng = parseLeafletCoordinate(myLocationPosition?.[1]);
        if (lat == null || lng == null || !myLocationIcon) return null;
        const accuracy = typeof myLocationAccuracyMeters === "number" && Number.isFinite(myLocationAccuracyMeters) ? myLocationAccuracyMeters : null;
        return [
          accuracy != null && accuracy > 0 ? (
            <Circle
              key="my-location:accuracy"
              center={[lat, lng]}
              radius={Math.min(Math.max(accuracy, 10), 350)}
              pathOptions={{
                color: "#3b82f6",
                fillColor: "#3b82f6",
                fillOpacity: 0.12,
                weight: 1,
              }}
            />
          ) : null,
          <Marker key="my-location:marker" position={[lat, lng]} icon={myLocationIcon} />,
        ];
      })()}
    </MapContainer>
  );
}
