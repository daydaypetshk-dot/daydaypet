"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import type { AdoptionRow } from "@/app/api/adoptions/route";
import { SiteFooter } from "@/components/SiteFooterNotice";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";

export default function AgencyPortalClient() {
  const [listings, setListings] = useState<AdoptionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [toast, setToast] = useState("");

  const reload = useCallback(async () => {
    setLoading(true);
    setAuthError("");
    try {
      const res = await fetch("/api/adoptions?mine=1", { cache: "no-store" });
      if (res.status === 401) {
        setAuthError("請先於日日寵登入貴機構／義工帳號，即可管理已上架嘅待領養動物。");
        setListings([]);
        return;
      }
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        items?: AdoptionRow[];
      } | null;
      if (res.ok && json?.ok) {
        setListings(Array.isArray(json.items) ? json.items : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const handleToggleAdopted = async (item: AdoptionRow) => {
    if (busyId) return;
    setBusyId(item.id);
    setToast("");
    const nextStatus = item.status === "adopted" ? "approved" : "adopted";
    try {
      const res = await fetch("/api/adoptions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, status: nextStatus }),
      });
      if (!res.ok) throw new Error("更新狀態失敗");
      setToast(
        nextStatus === "adopted"
          ? `✅ 已將「${item.pet_name}」標記為已獲領養並下架！`
          : `🔄 已重新上架「${item.pet_name}」`,
      );
      void reload();
    } catch (err) {
      setToast(`❌ ${err instanceof Error ? err.message : "更新失敗"}`);
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="min-h-[100svh] bg-slate-50 text-slate-900">
      <UnifiedSiteHeader activeNav="adopt" />

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <section className="rounded-3xl border border-rose-200 bg-gradient-to-br from-rose-50 via-white to-amber-50/70 p-6 shadow-sm">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-3 py-1 text-xs font-black text-rose-800">
            <span>🏛️</span>
            <span>領養機構自主上架工具</span>
          </div>
          <h1 className="mt-2.5 text-2xl font-black text-slate-900">領養機構工作台</h1>
          <p className="mt-1.5 text-sm font-semibold leading-relaxed text-slate-700">
            管理貴機構已上架嘅待領養毛孩資料。為保障申請人私隱，日日寵不收取任何實名領養或暫托申請表，有意領養市民會透過貴機構填寫嘅聯絡方式（WhatsApp／官方連結）直接聯絡貴機構。
          </p>
          <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-2.5 text-xs font-bold text-amber-900">
            🔄 提醒：請定期更新機構聯絡資料；當毛孩成功獲領養後，請即按「標記已獲領養（下架）」，避免市民重複查詢。
          </div>
        </section>

        {toast ? (
          <div className="mt-4 rounded-2xl bg-slate-900 px-4 py-3 text-sm font-black text-white">
            {toast}
          </div>
        ) : null}

        {authError ? (
          <div className="mt-6 rounded-3xl border border-amber-200 bg-white p-8 text-center shadow-sm">
            <div className="text-3xl">🔐</div>
            <div className="mt-2 text-base font-black text-slate-900">{authError}</div>
            <Link
              href="/adopt"
              className="mt-4 inline-flex min-h-[44px] items-center rounded-2xl bg-slate-900 px-5 py-3 text-sm font-black text-white hover:bg-slate-800"
            >
              前往領養牆登入帳號 →
            </Link>
          </div>
        ) : (
          <section className="mt-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-black text-slate-900">
                🐾 已上架待領養動物（{listings.length}）
              </h2>
              <Link
                href="/adopt"
                className="inline-flex min-h-[44px] items-center rounded-2xl bg-orange-500 px-5 py-2.5 text-sm font-black text-white shadow-sm hover:bg-orange-600"
              >
                ＋ 上架新待領養毛孩
              </Link>
            </div>

            {loading ? (
              <div className="rounded-3xl bg-white p-10 text-center text-sm font-semibold text-slate-500 ring-1 ring-slate-200">
                載入機構上架資料中…
              </div>
            ) : listings.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-sm">
                <div className="text-4xl">🐾</div>
                <div className="mt-2 text-base font-black text-slate-900">尚未上架任何待領養動物</div>
                <p className="mt-1 text-sm font-medium text-slate-600">
                  點選右上角「上架新待領養毛孩」即可免費發佈，並填寫貴機構嘅 WhatsApp 或官方聯絡連結。
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {listings.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
                  >
                    <div className="flex items-start gap-3.5">
                      {item.image_url ? (
                        <img
                          src={item.image_url}
                          alt={item.pet_name}
                          className="h-20 w-20 shrink-0 rounded-2xl object-cover ring-1 ring-slate-200"
                        />
                      ) : (
                        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-2xl">
                          🐾
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-black text-slate-900">{item.pet_name}</span>
                          <span
                            className={[
                              "rounded-full px-2.5 py-0.5 text-xs font-black",
                              item.status === "adopted"
                                ? "bg-slate-200 text-slate-700"
                                : item.status === "approved"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-amber-100 text-amber-800",
                            ].join(" ")}
                          >
                            {item.status === "adopted"
                              ? "已獲領養（已下架）"
                              : item.status === "approved"
                                ? "已上架公開"
                                : "審核中"}
                          </span>
                        </div>
                        <div className="mt-1 text-xs font-semibold text-slate-600">
                          {item.organization_name || "機構／義工"} · {item.district || "香港"}
                        </div>
                        {item.contact_info ? (
                          <div className="mt-1 truncate text-xs font-medium text-slate-500">
                            聯絡：{item.contact_info}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleToggleAdopted(item)}
                        className={[
                          "min-h-[44px] flex-1 rounded-2xl px-4 py-2 text-xs font-black transition disabled:opacity-60",
                          item.status === "adopted"
                            ? "bg-slate-100 text-slate-700 hover:bg-slate-200"
                            : "bg-emerald-600 text-white hover:bg-emerald-700",
                        ].join(" ")}
                      >
                        {item.status === "adopted"
                          ? "🔄 重新上架"
                          : "✅ 標記已獲領養（即時下架）"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
