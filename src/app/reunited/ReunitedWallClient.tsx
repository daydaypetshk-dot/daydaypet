"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import type { ReunitedPetCard } from "@/app/api/pets/reunited/route";
import { SiteFooter } from "@/components/SiteFooterNotice";
import { formatHongKongDateTime } from "@/components/sos/SosListPrimitives";

type SpeciesFilter = "all" | "dog" | "cat" | "bird" | "other";

const SPECIES_TABS: { key: SpeciesFilter; label: string }[] = [
  { key: "all", label: "✨ 全部" },
  { key: "dog", label: "🐶 狗狗" },
  { key: "cat", label: "🐱 貓咪" },
  { key: "bird", label: "🦜 雀鳥" },
  { key: "other", label: "🐾 其他" },
];

export default function ReunitedWallClient() {
  const [items, setItems] = useState<ReunitedPetCard[]>([]);
  const [stats, setStats] = useState({ total: 0, dog: 0, cat: 0, bird: 0, other: 0 });
  const [loading, setLoading] = useState(true);
  const [species, setSpecies] = useState<SpeciesFilter>("all");
  const [districtFilter, setDistrictFilter] = useState("all");
  const [copiedId, setCopiedId] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/pets/reunited", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        if (json?.ok && Array.isArray(json.items)) {
          setItems(json.items);
          if (json.stats) setStats(json.stats);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const districts = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (item.district) set.add(item.district);
    }
    return Array.from(set).sort();
  }, [items]);

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (species !== "all" && item.species !== species) return false;
      if (districtFilter !== "all" && item.district !== districtFilter) return false;
      return true;
    });
  }, [items, species, districtFilter]);

  const handleShareGoodNews = async (item: ReunitedPetCard) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "https://www.daydaypethk.com";
    const text = [
      `🎉【好消息！平安回家】「${item.petName}」已經安全返屋企啦！`,
      `📍 地點：${item.locationName}`,
      `多謝各位香港街坊同熱心義工幫手轉發同提供目擊線索 🙏`,
      `睇更多平安尋回故事：${origin}/reunited`,
      `#日日寵 #DayDayPet #平安回家 #已尋回故事牆`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId(""), 2200);
    } catch {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <div className="min-h-[100svh] bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2 text-base font-black text-slate-900">
            <span>🐾</span>
            <span>日日寵 DayDayPet</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/?mode=sos"
              className="rounded-xl bg-red-50 px-3.5 py-2 text-xs font-black text-red-700 ring-1 ring-red-200 transition hover:bg-red-100"
            >
              🚨 SOS 尋寵地圖
            </Link>
            <Link
              href="/?mode=life"
              className="rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-black text-slate-700 transition hover:bg-slate-200"
            >
              🗺️ 寵物指南
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {/* Hero Banner */}
        <section className="rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-amber-50/70 p-6 shadow-sm sm:p-9">
          <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-black text-emerald-800">
                <span>🎉</span>
                <span>日日寵 · 已尋回故事牆</span>
              </div>
              <h1 className="mt-3 text-2xl font-black tracking-tight text-slate-900 sm:text-4xl">
                每一次平安回家，都值得被記住。
              </h1>
              <p className="mt-3 text-sm font-semibold leading-relaxed text-slate-600 sm:text-base">
                多謝每一位幫手轉發街招、留意街角動靜、同埋即時回報目擊線索嘅香港街坊。以下每一張相片，都係一個重聚嘅好消息！
              </p>
            </div>

            <div className="grid shrink-0 grid-cols-2 gap-2.5 sm:grid-cols-2">
              <div className="rounded-2xl bg-white px-5 py-4 text-center shadow-sm ring-1 ring-emerald-200/80">
                <div className="text-3xl font-black text-emerald-600">{stats.total}</div>
                <div className="mt-0.5 text-xs font-bold text-slate-500">已平安尋回</div>
              </div>
              <div className="rounded-2xl bg-white px-4 py-4 text-center shadow-sm ring-1 ring-slate-200">
                <div className="text-xs font-black text-slate-700">
                  🐶 {stats.dog} · 🐱 {stats.cat}
                </div>
                <div className="mt-1 text-xs font-black text-slate-700">
                  🦜 {stats.bird} · 🐾 {stats.other}
                </div>
                <div className="mt-1 text-[11px] font-semibold text-slate-400">各類毛孩重聚</div>
              </div>
            </div>
          </div>
        </section>

        {/* Filters */}
        <section className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {SPECIES_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setSpecies(tab.key)}
                className={[
                  "rounded-full px-4 py-2 text-xs font-black transition",
                  species === tab.key
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100",
                ].join(" ")}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {districts.length > 0 ? (
            <select
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              className="rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-sm outline-none focus:border-emerald-500"
            >
              <option value="all">全部地區（{items.length}）</option>
              {districts.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          ) : null}
        </section>

        {/* Content */}
        {loading ? (
          <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-80 animate-pulse rounded-3xl bg-white ring-1 ring-slate-200" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="mt-8 rounded-3xl border border-emerald-200/80 bg-white p-8 text-center shadow-sm sm:p-12">
            <div className="text-5xl">🏠💛</div>
            <h2 className="mt-4 text-xl font-black text-slate-900">
              {items.length === 0 ? "已尋回故事牆剛剛啟用！" : "此篩選條件暫未有已尋回紀錄"}
            </h2>
            <p className="mx-auto mt-2 max-w-lg text-sm font-semibold leading-relaxed text-slate-600">
              只要主人喺「🐾 我的尋寵報料」將個案標記為「🎉 已平安尋回」，或由管理員核實結案，毛孩嘅平安回家好消息就會自動出現喺呢幅故事牆，俾其他搵緊毛孩嘅家長一份希望同力量！
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href="/?mode=sos"
                className="rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-black text-white shadow-sm transition hover:bg-emerald-700"
              >
                🚨 返回 SOS 尋寵地圖幫手留意
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((item) => (
              <article
                key={item.id}
                className="flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <div className="relative aspect-[4/3] w-full bg-slate-100">
                  {item.photoUrl ? (
                    <img
                      src={item.photoUrl}
                      alt={`${item.petName} 平安回家`}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-4xl text-slate-300">
                      🐾
                    </div>
                  )}
                  <div className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-emerald-600/95 px-3 py-1 text-xs font-black text-white shadow-md">
                    <span>🎉</span>
                    <span>已平安回家</span>
                  </div>
                  {item.sightingCount > 0 ? (
                    <div className="absolute bottom-3 right-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-black text-slate-700 shadow-sm backdrop-blur-sm">
                      👀 {item.sightingCount} 條街坊線索
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-lg font-black text-slate-900">{item.petName}</h2>
                    <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
                      {item.district}
                    </span>
                  </div>

                  <div className="mt-2 space-y-1 text-xs font-semibold text-slate-500">
                    <div>📍 {item.locationName}</div>
                    {item.breed ? <div>🏷️ {item.breed}</div> : null}
                    {item.lostTime ? <div>⏰ {formatHongKongDateTime(item.lostTime)}</div> : null}
                  </div>

                  {item.features ? (
                    <p className="mt-3 line-clamp-3 whitespace-pre-line rounded-2xl bg-slate-50 p-3 text-xs font-medium leading-relaxed text-slate-600">
                      {item.features}
                    </p>
                  ) : null}

                  <div className="mt-auto pt-4">
                    <button
                      type="button"
                      onClick={() => void handleShareGoodNews(item)}
                      className="w-full rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-black text-emerald-800 transition hover:bg-emerald-100"
                    >
                      {copiedId === item.id ? "✅ 已複製好消息文案！" : "💬 分享平安回家好消息"}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
