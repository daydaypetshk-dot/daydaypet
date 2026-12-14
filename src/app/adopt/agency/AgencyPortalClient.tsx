"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { AdoptionApplicationRow } from "@/app/api/adoptions/applications/route";
import type { AdoptionRow } from "@/app/api/adoptions/route";
import { SiteFooter } from "@/components/SiteFooterNotice";

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function getDaysUntil(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const t = new Date(`${dateStr}T00:00:00`).getTime();
  if (!Number.isFinite(t)) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((t - today.getTime()) / (24 * 60 * 60 * 1000));
}

function toWaHref(phone: string, text: string) {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "";
  const full = digits.length === 8 ? `852${digits}` : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}

export default function AgencyPortalClient() {
  const [tab, setTab] = useState<"applications" | "followups" | "listings">("applications");
  const [apps, setApps] = useState<AdoptionApplicationRow[]>([]);
  const [listings, setListings] = useState<AdoptionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const [migrationPending, setMigrationPending] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "adopt" | "foster">("all");
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [followupDrafts, setFollowupDrafts] = useState<Record<string, string>>({});

  const loadAll = useCallback(async () => {
    setLoading(true);
    setAuthError("");
    try {
      const [appsRes, listRes] = await Promise.all([
        fetch("/api/adoptions/applications", { cache: "no-store" }),
        fetch("/api/adoptions?mine=1", { cache: "no-store" }),
      ]);
      if (appsRes.status === 401 || listRes.status === 401) {
        setAuthError("請先登入你的領養機構／義工帳號，以管理待領養動物及審批申請表。");
        return;
      }
      const appsJson = (await appsRes.json().catch(() => null)) as {
        ok?: boolean;
        migrationPending?: boolean;
        items?: AdoptionApplicationRow[];
      } | null;
      const listJson = (await listRes.json().catch(() => null)) as {
        ok?: boolean;
        items?: AdoptionRow[];
      } | null;
      if (appsJson?.ok) {
        setMigrationPending(Boolean(appsJson.migrationPending));
        setApps(Array.isArray(appsJson.items) ? appsJson.items : []);
      }
      if (listJson?.ok) {
        setListings(Array.isArray(listJson.items) ? listJson.items : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const updateApplication = async (
    id: string,
    payload: Partial<{
      status: AdoptionApplicationRow["status"];
      agency_note: string;
      adopted_at: string;
      followup_date: string;
      followup_done: boolean;
    }>,
  ) => {
    setBusyId(id);
    try {
      const res = await fetch("/api/adoptions/applications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...payload }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; item?: AdoptionApplicationRow } | null;
      if (res.ok && json?.ok && json.item) {
        setApps((prev) => prev.map((row) => (row.id === id ? json.item! : row)));
      }
    } finally {
      setBusyId("");
    }
  };

  const filteredApps = useMemo(() => {
    return apps.filter((a) => (typeFilter === "all" ? true : a.application_type === typeFilter));
  }, [apps, typeFilter]);

  const followupItems = useMemo(() => {
    return apps
      .filter((a) => a.status === "approved" || Boolean(a.followup_date))
      .sort((a, b) => {
        if (a.followup_done !== b.followup_done) return a.followup_done ? 1 : -1;
        return String(a.followup_date || "9999").localeCompare(String(b.followup_date || "9999"));
      });
  }, [apps]);

  const dueFollowupCount = useMemo(
    () =>
      followupItems.filter((a) => {
        if (a.followup_done || !a.followup_date) return false;
        const days = getDaysUntil(a.followup_date);
        return days !== null && days <= 7;
      }).length,
    [followupItems],
  );

  return (
    <div className="min-h-[100svh] bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2 text-base font-black text-slate-900">
            <span>🐾</span>
            <span>日日寵 · 領養機構管理後台</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/adopt"
              className="rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-black text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100"
            >
              ❤️ 返回領養牆／上架動物
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <section className="rounded-3xl border border-rose-200 bg-gradient-to-br from-rose-50 via-white to-amber-50/70 p-6 shadow-sm">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-3 py-1 text-xs font-black text-rose-800">
            <span>🏛️</span>
            <span>機構自主管理工具 · 平台絕不自動批核</span>
          </div>
          <h1 className="mt-2.5 text-2xl font-black text-slate-900">領養機構工作台</h1>
          <p className="mt-1.5 text-xs font-semibold leading-relaxed text-slate-600 sm:text-sm">
            一站式管理待領養動物上架、審核實名領養申請表與暫托配對，並設定領養後家訪／相片跟進提醒。所有領養及暫托批核權完全歸屬貴機構，申請人私隱資料絕不公開。
          </p>
        </section>

        {authError ? (
          <div className="mt-6 rounded-3xl border border-amber-200 bg-white p-8 text-center shadow-sm">
            <div className="text-3xl">🔐</div>
            <div className="mt-2 text-base font-black text-slate-900">{authError}</div>
            <Link
              href="/adopt"
              className="mt-4 inline-block rounded-2xl bg-slate-900 px-5 py-3 text-xs font-black text-white hover:bg-slate-800"
            >
              前往領養牆登入帳號 →
            </Link>
          </div>
        ) : (
          <>
            {migrationPending ? (
              <div className="mt-5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs font-bold text-amber-900">
                資料表 `adoption_applications` 尚未建立，請先喺 Supabase SQL Editor 執行 `supabase/migrations/055_adoption_agency_tools.sql`。
              </div>
            ) : null}

            {/* Tabs */}
            <div className="mt-6 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setTab("applications")}
                className={[
                  "rounded-2xl px-4 py-2.5 text-xs font-black transition sm:text-sm",
                  tab === "applications"
                    ? "bg-slate-900 text-white shadow-sm"
                    : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100",
                ].join(" ")}
              >
                📝 領養／暫托申請表（{apps.length}）
              </button>
              <button
                type="button"
                onClick={() => setTab("followups")}
                className={[
                  "rounded-2xl px-4 py-2.5 text-xs font-black transition sm:text-sm",
                  tab === "followups"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100",
                ].join(" ")}
              >
                📅 領養後跟進提醒{dueFollowupCount > 0 ? `（🔔 ${dueFollowupCount} 待跟進）` : `（${followupItems.length}）`}
              </button>
              <button
                type="button"
                onClick={() => setTab("listings")}
                className={[
                  "rounded-2xl px-4 py-2.5 text-xs font-black transition sm:text-sm",
                  tab === "listings"
                    ? "bg-rose-600 text-white shadow-sm"
                    : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100",
                ].join(" ")}
              >
                🐾 我上架的待領養動物（{listings.length}）
              </button>
            </div>

            {loading ? (
              <div className="mt-6 rounded-3xl bg-white p-10 text-center text-sm font-semibold text-slate-500 ring-1 ring-slate-200">
                載入機構資料中…
              </div>
            ) : tab === "applications" ? (
              <div className="mt-5 space-y-4">
                <div className="flex flex-wrap gap-2">
                  {[
                    { key: "all" as const, label: "全部申請" },
                    { key: "adopt" as const, label: "❤️ 領養申請" },
                    { key: "foster" as const, label: "🤝 暫托配對申請" },
                  ].map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setTypeFilter(f.key)}
                      className={[
                        "rounded-full px-3.5 py-1.5 text-xs font-black transition",
                        typeFilter === f.key
                          ? "bg-rose-600 text-white"
                          : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100",
                      ].join(" ")}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {filteredApps.length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm font-semibold text-slate-500">
                    暫時未有收到申請表。當市民喺領養牆為貴機構嘅毛孩遞交申請表後，就會即時顯示喺呢度。
                  </div>
                ) : (
                  filteredApps.map((app) => {
                    const petName = app.pet_adoptions?.pet_name || "一般暫托／領養配對";
                    const waUrl = toWaHref(
                      app.phone,
                      `你好 ${app.real_name}，這裡是負責「${petName}」的領養機構，已收到你在日日寵遞交的申請表，想進一步聯絡了解！`,
                    );
                    const noteVal = noteDrafts[app.id] ?? app.agency_note ?? "";
                    return (
                      <div key={app.id} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={[
                                  "rounded-full px-2.5 py-0.5 text-[11px] font-black",
                                  app.application_type === "foster"
                                    ? "bg-sky-100 text-sky-800"
                                    : "bg-rose-100 text-rose-800",
                                ].join(" ")}
                              >
                                {app.application_type === "foster" ? "🤝 暫托配對" : "❤️ 領養申請"}
                              </span>
                              <span className="text-base font-black text-slate-900">
                                {petName} · 申請人：{app.real_name}
                              </span>
                              <span
                                className={[
                                  "rounded-full px-2.5 py-0.5 text-[11px] font-black",
                                  app.status === "approved"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : app.status === "rejected"
                                      ? "bg-slate-200 text-slate-600"
                                      : app.status === "contacted"
                                        ? "bg-sky-100 text-sky-800"
                                        : "bg-amber-100 text-amber-900",
                                ].join(" ")}
                              >
                                {app.status === "approved"
                                  ? "✅ 機構已批核"
                                  : app.status === "rejected"
                                    ? "未配對"
                                    : app.status === "contacted"
                                      ? "💬 已聯絡評估中"
                                      : "⏳ 待機構審批"}
                              </span>
                            </div>
                            <div className="mt-2 grid grid-cols-1 gap-1.5 text-xs font-semibold text-slate-700 sm:grid-cols-2">
                              <div>📞 電話／WhatsApp：{app.phone}</div>
                              {app.email ? <div>✉️ 電郵：{app.email}</div> : null}
                              <div className="sm:col-span-2">🏠 實名居住地址：{app.address}{app.housing_type ? `（${app.housing_type}）` : ""}</div>
                              {app.foster_duration ? <div className="sm:col-span-2">⏱️ 可配合暫托時長：{app.foster_duration}</div> : null}
                              <div className="sm:col-span-2 rounded-xl bg-slate-50 p-2.5">
                                <span className="font-black text-slate-900">🐾 養寵經驗：</span>
                                {app.pet_experience}
                              </div>
                              {app.message ? (
                                <div className="sm:col-span-2 rounded-xl bg-slate-50 p-2.5">
                                  <span className="font-black text-slate-900">💬 補充說話：</span>
                                  {app.message}
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center">
                          <input
                            value={noteVal}
                            onChange={(e) => setNoteDrafts((prev) => ({ ...prev, [app.id]: e.target.value }))}
                            placeholder="機構內部備註／回覆原因（選填）"
                            className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                          />
                          <div className="flex flex-wrap gap-1.5">
                            {waUrl ? (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-black text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100"
                              >
                                💬 WhatsApp
                              </a>
                            ) : null}
                            <button
                              type="button"
                              disabled={busyId === app.id}
                              onClick={() =>
                                void updateApplication(app.id, { status: "contacted", agency_note: noteVal })
                              }
                              className="rounded-xl bg-sky-600 px-3 py-2 text-xs font-black text-white hover:bg-sky-700 disabled:opacity-60"
                            >
                              聯絡評估中
                            </button>
                            <button
                              type="button"
                              disabled={busyId === app.id}
                              onClick={() =>
                                void updateApplication(app.id, {
                                  status: "approved",
                                  agency_note: noteVal,
                                  adopted_at: new Date().toISOString().slice(0, 10),
                                  followup_date: app.followup_date || addDaysIso(14),
                                })
                              }
                              className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-60"
                            >
                              ✅ 批核通過（+14日跟進）
                            </button>
                            <button
                              type="button"
                              disabled={busyId === app.id}
                              onClick={() =>
                                void updateApplication(app.id, { status: "rejected", agency_note: noteVal })
                              }
                              className="rounded-xl bg-slate-200 px-3 py-2 text-xs font-black text-slate-700 hover:bg-slate-300 disabled:opacity-60"
                            >
                              未合適
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            ) : tab === "followups" ? (
              <div className="mt-5 space-y-3">
                {followupItems.length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm font-semibold text-slate-500">
                    暫未有領養後跟進排程。批核領養申請後，系統會自動建立領養後 14 日跟進提醒，你亦可自訂 30 日／90 日家訪日期。
                  </div>
                ) : (
                  followupItems.map((item) => {
                    const days = getDaysUntil(item.followup_date);
                    const dateVal = followupDrafts[item.id] ?? item.followup_date ?? addDaysIso(14);
                    const petName = item.pet_adoptions?.pet_name || "毛孩";
                    const waUrl = toWaHref(
                      item.phone,
                      `你好 ${item.real_name}，想跟進一下「${petName}」近況，請問佢適應得點樣呀？方便影幾張相分享嗎？🐾`,
                    );
                    return (
                      <div key={item.id} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-base font-black text-slate-900">
                                🐾 {petName}（領養人：{item.real_name}）
                              </span>
                              {item.followup_done ? (
                                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-black text-emerald-800">
                                  ✅ 已完成跟進
                                </span>
                              ) : days !== null && days <= 0 ? (
                                <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-black text-red-700">
                                  🔔 今日／已到期跟進
                                </span>
                              ) : days !== null ? (
                                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-black text-amber-900">
                                  ⏳ {days} 日後跟進（{item.followup_date}）
                                </span>
                              ) : null}
                            </div>
                            <div className="mt-1 text-xs font-semibold text-slate-500">
                              📞 {item.phone} · 🏠 {item.address}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="date"
                              value={dateVal}
                              onChange={(e) => setFollowupDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                              className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold"
                            />
                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() =>
                                void updateApplication(item.id, { followup_date: dateVal, followup_done: false })
                              }
                              className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-black text-white hover:bg-slate-800"
                            >
                              💾 改跟進日
                            </button>
                            {waUrl ? (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-black text-emerald-800 ring-1 ring-emerald-200"
                              >
                                💬 WhatsApp 問近況
                              </a>
                            ) : null}
                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() =>
                                void updateApplication(item.id, { followup_done: !item.followup_done })
                              }
                              className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-black text-white hover:bg-emerald-700"
                            >
                              {item.followup_done ? "重開跟進" : "✅ 標記已跟進"}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            ) : (
              <div className="mt-5 space-y-3">
                <div className="flex justify-end">
                  <Link
                    href="/adopt"
                    className="rounded-2xl bg-rose-600 px-4 py-2.5 text-xs font-black text-white shadow-sm hover:bg-rose-700"
                  >
                    ＋ 去領養牆上架新待領養動物
                  </Link>
                </div>
                {listings.length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm font-semibold text-slate-500">
                    尚未以本帳號上架待領養動物。點擊上方按鈕即可免費上架待領養毛孩！
                  </div>
                ) : (
                  listings.map((pet) => (
                    <div key={pet.id} className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
                      <div className="flex items-center gap-3">
                        {pet.image_url ? (
                          <img src={pet.image_url} alt={pet.pet_name} className="h-14 w-14 rounded-2xl object-cover" />
                        ) : (
                          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-2xl">🐾</div>
                        )}
                        <div>
                          <div className="text-sm font-black text-slate-900">
                            {pet.pet_name} · <span className="text-xs font-bold text-slate-500">{pet.district}</span>
                          </div>
                          <div className="mt-0.5 text-xs font-semibold text-slate-500">
                            狀態：{pet.status} {pet.organization_name ? `· ${pet.organization_name}` : ""}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
