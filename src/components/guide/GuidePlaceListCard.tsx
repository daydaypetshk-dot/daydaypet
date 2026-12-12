"use client";

import { formatDistanceMeters, isActiveFeaturedPlace, type LifeGuideItem } from "@/lib/pets/guide-utils";

type GuidePlaceListCardProps = {
  item: LifeGuideItem;
  active: boolean;
  onClick: () => void;
};

/**
 * List card for a Hong Kong Pet Guide place, surfacing featured monetization badge, district, distance, rating, and 24h emergency status.
 */
export default function GuidePlaceListCard({ item, active, onClick }: GuidePlaceListCardProps) {
  const compactFeatureLabels = item.featureBadges.map((badge) => ({
    ...badge,
    compact: badge.label.includes(" ") ? badge.label.split(" ").slice(1).join(" ").trim() : badge.label,
  }));
  const distanceLabel = formatDistanceMeters(item.distance_meters ?? null);
  const meta = item.parsedMetadata;
  const featured = isActiveFeaturedPlace(item);
  const claimed = item.business_status === "claimed";

  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        "w-full overflow-hidden rounded-2xl border bg-white text-left shadow-sm transition",
        active
          ? "border-orange-400 ring-2 ring-orange-200"
          : featured
            ? "border-amber-300 bg-gradient-to-br from-amber-50/50 to-white ring-1 ring-amber-200/80 hover:border-amber-400 hover:shadow-md"
            : "border-slate-200 hover:border-orange-200 hover:shadow-md",
      ].join(" ")}
    >
      <div className="p-4">
        {(featured || claimed) ? (
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            {featured ? (
              <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-black text-slate-950 shadow-sm">
                👑 精選推薦
              </span>
            ) : null}
            {claimed ? (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-black text-emerald-700 ring-1 ring-emerald-200">
                ✅ 已認證商戶
              </span>
            ) : null}
          </div>
        ) : null}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <div className="truncate text-sm font-black text-slate-900">{item.title}</div>
            </div>
            <div className="mt-1 line-clamp-2 text-xs font-semibold leading-relaxed text-slate-600">{item.address}</div>
          </div>
          <div className="shrink-0 text-right">
            <div className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-black text-slate-700">{item.district}</div>
            {distanceLabel ? (
              <div className="mt-1 text-[11px] font-black text-slate-500">{distanceLabel}</div>
            ) : null}
          </div>
        </div>

        {(meta.is24hEmergency || meta.rating != null || meta.phone) ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {meta.is24hEmergency ? (
              <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-black text-red-700 ring-1 ring-red-200">
                🚑 24小時急症
              </span>
            ) : null}
            {meta.rating != null ? (
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-black text-amber-800 ring-1 ring-amber-200">
                Google ⭐ {meta.rating.toFixed(1)}
                {meta.reviewCount != null ? ` (${meta.reviewCount})` : ""}
              </span>
            ) : null}
            {meta.phone ? (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-black text-emerald-700 ring-1 ring-emerald-200">
                📞 {meta.phone}
              </span>
            ) : null}
          </div>
        ) : null}

        {(meta.isTemporarilyClosed || meta.temporaryNotice) ? (
          <div
            className={[
              "mt-2 rounded-xl px-2.5 py-1.5 text-[11px] font-black ring-1",
              meta.isTemporarilyClosed
                ? "bg-red-50 text-red-700 ring-red-200"
                : "bg-amber-50 text-amber-900 ring-amber-200",
            ].join(" ")}
          >
            {meta.isTemporarilyClosed ? "🚧 暫時關閉" : "⚠️ 特別通告"}
            {meta.temporaryNotice ? `：${meta.temporaryNotice.slice(0, 32)}${meta.temporaryNotice.length > 32 ? "…" : ""}` : ""}
          </div>
        ) : null}

        {item.promo_title ? (
          <div className="mt-2 truncate rounded-xl bg-amber-50 px-2.5 py-1.5 text-[11px] font-black text-amber-900 ring-1 ring-amber-200">
            🎁 優惠：{item.promo_title}
          </div>
        ) : null}

        <div className="mt-3 flex flex-wrap gap-1.5">
          <span className="rounded-full bg-orange-50 px-2 py-1 text-[11px] font-black text-orange-700 ring-1 ring-orange-100">
            {item.category_name}
          </span>
          {(item.subcategory_names.length > 0 ? item.subcategory_names : [item.subcategory_name]).map((name) => (
            <span
              key={`${item.id}-${name}`}
              className="rounded-full bg-amber-50 px-2 py-1 text-[11px] font-black text-amber-800 ring-1 ring-amber-100"
            >
              {name}
            </span>
          ))}
          {compactFeatureLabels.length > 0
            ? compactFeatureLabels.map((badge) => (
                <span
                  key={`${item.id}-${badge.key}`}
                  className={`rounded-full px-2 py-1 text-[11px] font-black ring-1 ${badge.className}`}
                >
                  {badge.compact}
                </span>
              ))
            : null}
        </div>
      </div>
    </button>
  );
}
