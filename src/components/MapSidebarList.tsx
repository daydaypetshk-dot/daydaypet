"use client";

import type { MutableRefObject } from "react";

import GuidePlaceListCard from "@/components/guide/GuidePlaceListCard";
import { SosPetListCard, type SosCase } from "@/components/sos/SosListPrimitives";
import type { LifeGuideItem } from "@/lib/pets/guide-utils";

type SidebarFilterControlsProps = {
  mode: "life" | "sos";
  compact?: boolean;
  districtOptions: string[];
  selectedDistrict: string;
  onChangeDistrict: (district: string) => void;
  sosSearchQuery: string;
  onChangeSosSearchQuery: (value: string) => void;
  guideSearchQuery: string;
  onChangeGuideSearchQuery: (value: string) => void;
};

/**
 * Shared keyword search input and district selector used in both desktop sidebar and mobile drawer.
 */
export function SidebarFilterControls({
  mode,
  compact = false,
  districtOptions,
  selectedDistrict,
  onChangeDistrict,
  sosSearchQuery,
  onChangeSosSearchQuery,
  guideSearchQuery,
  onChangeGuideSearchQuery,
}: SidebarFilterControlsProps) {
  const searchValue = mode === "sos" ? sosSearchQuery : guideSearchQuery;
  const setSearchValue = mode === "sos" ? onChangeSosSearchQuery : onChangeGuideSearchQuery;
  const searchPlaceholder =
    mode === "sos" ? "搜尋寵物名、街名、品種或特徵…" : "搜尋場地名稱、地址、電話或專科…";

  return (
    <>
      <div className="mt-3">
        <div className="text-[11px] font-black tracking-wide text-slate-500">關鍵字搜尋</div>
        <div className="relative mt-1.5">
          <input
            type="text"
            value={searchValue}
            onChange={(e) => setSearchValue(e.target.value)}
            placeholder={searchPlaceholder}
            className={[
              "w-full rounded-2xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 shadow-sm outline-none ring-1 ring-black/5 placeholder:text-slate-400 focus:ring-2 focus:ring-slate-300",
              compact ? "px-3 py-2.5 pr-9" : "px-4 py-3 pr-9",
            ].join(" ")}
          />
          {searchValue ? (
            <button
              type="button"
              onClick={() => setSearchValue("")}
              aria-label="清除搜尋字詞"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-black text-slate-600 hover:bg-slate-200"
            >
              ✕
            </button>
          ) : null}
        </div>
      </div>

      <div className="mt-3">
        <label htmlFor={compact ? "district-filter-desktop" : "district-filter-mobile"} className="block text-[11px] font-black tracking-wide text-slate-500">
          分區篩選
        </label>
        <select
          id={compact ? "district-filter-desktop" : "district-filter-mobile"}
          aria-label="分區篩選"
          value={districtOptions.includes(selectedDistrict) ? selectedDistrict : "全部"}
          onChange={(e) => {
            const nextVal = e.currentTarget.value;
            if (districtOptions.includes(nextVal)) {
              onChangeDistrict(nextVal);
            }
          }}
          className={[
            "mt-2 w-full rounded-2xl border text-sm font-black shadow-sm outline-none transition",
            "bg-white text-slate-900 border-slate-200 ring-1 ring-black/5",
            "hover:bg-slate-50 focus:ring-2 focus:ring-slate-300",
            compact ? "px-3 py-2.5" : "px-4 py-3",
          ].join(" ")}
        >
          {districtOptions.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

type SidebarResultsListProps = {
  mode: "life" | "sos";
  isLoadingSosCases: boolean;
  sosCasesError: string | null;
  hasRemoteCases: boolean;
  onRetrySosCases: () => void;
  filteredSosCases: SosCase[];
  focusedPetId: string;
  onSelectSosCase: (c: SosCase) => void;
  hasActiveSosFilters: boolean;
  onResetSosFilters: () => void;
  isLoadingGuidePlaces: boolean;
  guidePlacesError: string | null;
  hasGuidePlaces: boolean;
  onRetryGuidePlaces: () => void;
  filteredGuideItems: LifeGuideItem[];
  focusedGuidePlaceId: string;
  onSelectGuidePlace: (item: LifeGuideItem) => void;
  hasActiveGuideFilters: boolean;
  onResetGuideFilters: () => void;
  sosCardRefMap: MutableRefObject<Map<string, HTMLDivElement | null>>;
  guideCardRefMap: MutableRefObject<Map<string, HTMLDivElement | null>>;
};

/**
 * Shared results list with loading, error+retry, empty-filter reset, and item cards for SOS and Guide modes.
 */
export function SidebarResultsList({
  mode,
  isLoadingSosCases,
  sosCasesError,
  hasRemoteCases,
  onRetrySosCases,
  filteredSosCases,
  focusedPetId,
  onSelectSosCase,
  hasActiveSosFilters,
  onResetSosFilters,
  isLoadingGuidePlaces,
  guidePlacesError,
  hasGuidePlaces,
  onRetryGuidePlaces,
  filteredGuideItems,
  focusedGuidePlaceId,
  onSelectGuidePlace,
  hasActiveGuideFilters,
  onResetGuideFilters,
  sosCardRefMap,
  guideCardRefMap,
}: SidebarResultsListProps) {
  if (mode === "sos") {
    if (isLoadingSosCases && !hasRemoteCases) {
      return (
        <div className="rounded-2xl bg-slate-50 px-4 py-4 text-sm font-semibold text-slate-600 ring-1 ring-slate-200">
          正在載入尋寵案件資料…
        </div>
      );
    }
    if (sosCasesError && !hasRemoteCases) {
      return (
        <div className="space-y-3 rounded-2xl bg-red-50 px-4 py-4 text-sm font-semibold text-red-700 ring-1 ring-red-200">
          <div>{sosCasesError}</div>
          <button
            type="button"
            onClick={onRetrySosCases}
            className="rounded-xl bg-red-600 px-3 py-2 text-xs font-black text-white hover:bg-red-700"
          >
            重新載入
          </button>
        </div>
      );
    }
    if (filteredSosCases.length === 0) {
      return (
        <div className="space-y-2 rounded-2xl bg-slate-50 px-4 py-4 text-sm font-semibold text-slate-600 ring-1 ring-slate-200">
          <div>目前篩選條件下暫無尋寵案件</div>
          {hasActiveSosFilters ? (
            <button
              type="button"
              onClick={onResetSosFilters}
              className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-black text-white hover:bg-slate-800"
            >
              重設全部篩選
            </button>
          ) : null}
        </div>
      );
    }
    return (
      <div className="space-y-3">
        {filteredSosCases.map((c) => (
          <div key={c.id} ref={(el) => void sosCardRefMap.current.set(c.id, el)}>
            <SosPetListCard c={c} active={focusedPetId === c.id} onClick={() => onSelectSosCase(c)} />
          </div>
        ))}
      </div>
    );
  }

  if (isLoadingGuidePlaces && !hasGuidePlaces) {
    return (
      <div className="rounded-2xl bg-slate-50 px-4 py-4 text-sm font-semibold text-slate-600 ring-1 ring-slate-200">
        正在載入指南設施資料…
      </div>
    );
  }
  if (guidePlacesError && !hasGuidePlaces) {
    return (
      <div className="space-y-3 rounded-2xl bg-red-50 px-4 py-4 text-sm font-semibold text-red-700 ring-1 ring-red-200">
        <div>{guidePlacesError}</div>
        <button
          type="button"
          onClick={onRetryGuidePlaces}
          className="rounded-xl bg-red-600 px-3 py-2 text-xs font-black text-white hover:bg-red-700"
        >
          重新載入
        </button>
      </div>
    );
  }
  if (filteredGuideItems.length === 0) {
    return (
      <div className="space-y-2 rounded-2xl bg-slate-50 px-4 py-4 text-sm font-semibold text-slate-600 ring-1 ring-slate-200">
        <div>目前篩選條件下未有對應設施資料</div>
        {hasActiveGuideFilters ? (
          <button
            type="button"
            onClick={onResetGuideFilters}
            className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-black text-white hover:bg-slate-800"
          >
            重設全部篩選
          </button>
        ) : null}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {filteredGuideItems.map((item) => (
        <div key={item.id} ref={(el) => void guideCardRefMap.current.set(item.id, el)}>
          <GuidePlaceListCard
            item={item}
            active={focusedGuidePlaceId === item.id}
            onClick={() => onSelectGuidePlace(item)}
          />
        </div>
      ))}
    </div>
  );
}
