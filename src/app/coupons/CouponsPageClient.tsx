"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import type { MerchantCouponRow } from "@/app/api/coupons/route";
import { SiteFooter } from "@/components/SiteFooterNotice";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";

type MyClaimedCouponItem = {
  id: string;
  coupon_id: string;
  claim_code: string;
  status: string;
  claimed_at: string;
  redeemed_at?: string | null;
  coupon_title: string;
  discount_label: string;
  expires_at: string | null;
  place_id: string;
  place_name: string;
  place_district: string;
};

export default function CouponsPageClient() {
  const [items, setItems] = useState<MerchantCouponRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);
  const [districtFilter, setDistrictFilter] = useState("all");
  const [claimTarget, setClaimTarget] = useState<MerchantCouponRow | null>(null);
  const [claimName, setClaimName] = useState("");
  const [claimPhone, setClaimPhone] = useState("");
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState("");
  const [myClaims, setMyClaims] = useState<MyClaimedCouponItem[]>([]);
  const [myClaimsAuthed, setMyClaimsAuthed] = useState(false);
  const [myClaimsLoading, setMyClaimsLoading] = useState(true);
  const [issuedTicket, setIssuedTicket] = useState<{
    code: string;
    couponTitle: string;
    discountLabel: string;
    placeName: string;
    address: string;
    alreadyClaimed?: boolean;
  } | null>(null);

  const loadMyClaims = async () => {
    try {
      const r = await fetch("/api/coupons/mine", { cache: "no-store" });
      if (!r.ok) {
        setMyClaimsAuthed(false);
        return;
      }
      const j = (await r.json().catch(() => null)) as {
        ok?: boolean;
        items?: MyClaimedCouponItem[];
      } | null;
      if (j?.ok) {
        setMyClaimsAuthed(true);
        setMyClaims(Array.isArray(j.items) ? j.items : []);
      }
    } catch {
      // ignore unauthenticated
    } finally {
      setMyClaimsLoading(false);
    }
  };

  useEffect(() => {
    void loadMyClaims();
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/coupons", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        if (json?.ok) {
          setMigrationPending(Boolean(json.migrationPending));
          setItems(Array.isArray(json.items) ? json.items : []);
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
    const s = new Set<string>();
    for (const item of items) {
      if (item.place?.district) s.add(item.place.district);
    }
    return Array.from(s).sort();
  }, [items]);

  const filtered = useMemo(
    () => items.filter((i) => districtFilter === "all" || i.place?.district === districtFilter),
    [items, districtFilter],
  );

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimTarget || claiming) return;
    setClaiming(true);
    setClaimError("");
    try {
      const res = await fetch("/api/coupons/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          coupon_id: claimTarget.id,
          claimant_name: claimName,
          claimant_phone: claimPhone,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        alreadyClaimed?: boolean;
        error?: string;
        claim?: { claim_code: string };
      } | null;
      if (!res.ok || !json?.ok || !json.claim) {
        throw new Error(json?.error || "領券失敗，請稍後再試");
      }
      setIssuedTicket({
        code: json.claim.claim_code,
        couponTitle: claimTarget.title,
        discountLabel: claimTarget.discount_label,
        placeName: claimTarget.place?.name || "合作商戶",
        address: claimTarget.place?.address || "",
        alreadyClaimed: Boolean(json.alreadyClaimed),
      });
      if (!json.alreadyClaimed) {
        setItems((prev) =>
          prev.map((c) => (c.id === claimTarget.id ? { ...c, claimed_count: (c.claimed_count || 0) + 1 } : c)),
        );
      }
      setClaimTarget(null);
      setClaimName("");
      setClaimPhone("");
      void loadMyClaims();
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : "領券失敗");
    } finally {
      setClaiming(false);
    }
  };

  return (
    <div className="min-h-[100svh] bg-slate-50 text-slate-900">
      <UnifiedSiteHeader activeNav="shop" />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <section className="rounded-3xl border border-orange-200 bg-gradient-to-br from-orange-50 via-white to-amber-50/70 p-6 shadow-sm sm:p-8">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-3 py-1 text-xs font-black text-orange-900">
            <span>🎟️</span>
            <span>免費領券 · 到店出示優惠碼即享優惠</span>
          </div>
          <h1 className="mt-3 text-2xl font-black text-slate-900 sm:text-3xl">香港寵物商戶專屬優惠券</h1>
          <p className="mt-2 max-w-2xl text-xs font-semibold leading-relaxed text-slate-600 sm:text-sm">
            免費領取各區寵物店、美容院、獸醫診所及酒店優惠券，到店向店員出示專屬優惠碼（DDP-XXXXXX）即可使用。商戶免費認證版即可免費出券，Pro／精選置頂方案專享置頂推廣！
          </p>
        </section>

        {/* Member's own claimed coupons list */}
        <section className="mt-5 rounded-3xl border border-emerald-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-black text-slate-900">
                🎟️ 我已領取的優惠券{myClaimsLoading ? "" : `（${myClaims.length}）`}
              </h2>
              <p className="mt-0.5 text-xs font-semibold text-slate-500">
                隨時喺呢度搵返你嘅優惠碼、商戶名稱、到期日同使用狀態，到店直接出示即可使用。
              </p>
            </div>
            {!myClaimsLoading && !myClaimsAuthed ? (
              <Link
                href="/login?next=/coupons"
                className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-black text-white hover:bg-slate-800"
              >
                登入查看我的優惠券 →
              </Link>
            ) : null}
          </div>
          {myClaimsLoading ? (
            <div className="mt-3 rounded-2xl bg-slate-50 p-4 text-center text-xs font-semibold text-slate-500">
              載入你嘅優惠券記錄中…
            </div>
          ) : myClaimsAuthed ? (
            myClaims.length === 0 ? (
              <div className="mt-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs font-semibold text-slate-500">
                你暫時未有已領取嘅優惠券，喺下面揀心水優惠券免費領取啦！
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {myClaims.map((cl) => (
                  <div
                    key={cl.id}
                    className="flex flex-col justify-between rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3.5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-lg bg-orange-500 px-2 py-0.5 text-[11px] font-black text-white">
                          {cl.discount_label || "優惠"}
                        </span>
                        <span
                          className={[
                            "rounded-full px-2 py-0.5 text-[11px] font-black",
                            cl.status === "redeemed"
                              ? "bg-slate-200 text-slate-600"
                              : "bg-emerald-100 text-emerald-800",
                          ].join(" ")}
                        >
                          {cl.status === "redeemed" ? "✅ 已使用" : "🎟️ 未使用"}
                        </span>
                      </div>
                      <div className="mt-2 text-sm font-black text-slate-900">{cl.coupon_title}</div>
                      <div className="mt-0.5 text-xs font-bold text-emerald-800">
                        🏪 {cl.place_name}
                        {cl.place_district ? `（${cl.place_district}）` : ""}
                      </div>
                      {cl.expires_at ? (
                        <div className="mt-1 text-[11px] font-semibold text-slate-500">
                          有效期至：{cl.expires_at}
                        </div>
                      ) : null}
                    </div>
                    <div className="mt-3 rounded-xl bg-white px-3 py-2 text-center font-mono text-base font-black tracking-wider text-orange-600 ring-1 ring-emerald-200">
                      {cl.claim_code}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : null}
        </section>

        {migrationPending ? (
          <div className="mt-5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs font-bold text-amber-900">
            優惠券資料表尚未建立，請先執行 `supabase/migrations/056_merchant_coupons.sql`。
          </div>
        ) : null}

        {districts.length > 0 ? (
          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setDistrictFilter("all")}
              className={[
                "rounded-full px-3.5 py-1.5 text-xs font-black transition",
                districtFilter === "all"
                  ? "bg-slate-900 text-white"
                  : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100",
              ].join(" ")}
            >
              全港地區（{items.length}）
            </button>
            {districts.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDistrictFilter(d)}
                className={[
                  "rounded-full px-3.5 py-1.5 text-xs font-black transition",
                  districtFilter === d
                    ? "bg-slate-900 text-white"
                    : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100",
                ].join(" ")}
              >
                {d}
              </button>
            ))}
          </div>
        ) : null}

        {loading ? (
          <div className="mt-6 rounded-3xl bg-white p-10 text-center text-sm font-semibold text-slate-500 ring-1 ring-slate-200">
            載入優惠券中…
          </div>
        ) : filtered.length === 0 ? (
          <div className="mt-6 rounded-3xl border border-dashed border-orange-300 bg-white p-10 text-center shadow-sm">
            <div className="text-4xl">🎟️</div>
            <h2 className="mt-3 text-lg font-black text-slate-900">優惠券專區已就緒，商戶優惠陸續上架中！</h2>
            <p className="mt-1.5 text-xs font-semibold text-slate-600">
              香港寵物商戶免費認領店舖後即可免費發佈店舖優惠券，吸客到店消費唔抽佣！
            </p>
            <Link
              href="/merchant"
              className="mt-4 inline-block rounded-2xl bg-orange-500 px-5 py-3 text-xs font-black text-white shadow-sm hover:bg-orange-600"
            >
              🏪 商戶立即免費出券 →
            </Link>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {filtered.map((coupon) => {
              const quotaLeft =
                coupon.total_quota != null ? Math.max(0, coupon.total_quota - (coupon.claimed_count || 0)) : null;
              const soldOut = quotaLeft !== null && quotaLeft <= 0;
              return (
                <article
                  key={coupon.id}
                  className={[
                    "flex flex-col rounded-3xl border bg-white p-5 shadow-sm transition hover:shadow-md",
                    coupon.isPromoted ? "border-amber-400 ring-1 ring-amber-200" : "border-slate-200",
                  ].join(" ")}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="rounded-xl bg-orange-500 px-3 py-1 text-sm font-black text-white shadow-sm">
                      {coupon.discount_label}
                    </span>
                    {coupon.place?.plan_tier === "featured" || coupon.place?.is_featured ? (
                      <span className="rounded-full bg-amber-300 px-2.5 py-0.5 text-[11px] font-black text-slate-950">
                        👑 精選置頂
                      </span>
                    ) : coupon.isPromoted ? (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-black text-amber-900">
                        ⭐ Pro 優先推廣
                      </span>
                    ) : null}
                  </div>

                  <h2 className="mt-3 text-base font-black text-slate-900">{coupon.title}</h2>
                  {coupon.place ? (
                    <div className="mt-1 text-xs font-bold text-emerald-700">
                      🏪 {coupon.place.name}（{coupon.place.district}）
                    </div>
                  ) : null}
                  {coupon.description ? (
                    <p className="mt-2 text-xs font-medium leading-relaxed text-slate-600">{coupon.description}</p>
                  ) : null}
                  {coupon.terms ? (
                    <div className="mt-2 rounded-xl bg-slate-50 p-2.5 text-[11px] font-semibold text-slate-500">
                      條款：{coupon.terms}
                    </div>
                  ) : null}

                  <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-500">
                    <span>已領 {coupon.claimed_count || 0} 張</span>
                    {quotaLeft !== null ? <span>· 餘 {quotaLeft} 張</span> : null}
                    {coupon.expires_at ? <span>· 有效期至 {coupon.expires_at}</span> : null}
                  </div>

                  <div className="mt-auto pt-4">
                    <button
                      type="button"
                      disabled={soldOut}
                      onClick={() => {
                        setClaimTarget(coupon);
                        setClaimError("");
                      }}
                      className="w-full rounded-2xl bg-slate-900 px-4 py-2.5 text-xs font-black text-white shadow-sm transition hover:bg-slate-800 disabled:bg-slate-300"
                    >
                      {soldOut ? "名額已滿" : "🎟️ 免費領取優惠券"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 text-xs font-medium leading-relaxed text-slate-600 shadow-sm sm:text-sm">
          <div className="font-black text-slate-800">📋 優惠券使用條款及聲明</div>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>每張優惠券均列明有效期、使用條件及名額，請於有效期內到店向店員出示優惠碼使用。</li>
            <li>所有優惠內容、適用範圍及最終決定權均歸發佈商戶所有；優惠碼不可兌換現金或與其他優惠同時使用（除商戶另行註明外）。</li>
            <li>日日寵 DayDayPet 僅提供優惠資訊展示及領券工具，並不負責實際兌現或交易糾紛。</li>
          </ul>
        </section>
      </main>

      {/* Claim Modal */}
      {claimTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
          onClick={() => setClaimTarget(null)}
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-black text-slate-900">🎟️ 領取「{claimTarget.title}」</h3>
            <p className="mt-1 text-xs font-semibold text-slate-500">
              {claimTarget.place?.name} · {claimTarget.discount_label}
            </p>
            <form onSubmit={(e) => void handleClaim(e)} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-black text-slate-700">稱呼（選填，方便店員核對）</label>
                <input
                  value={claimName}
                  onChange={(e) => setClaimName(e.target.value)}
                  placeholder="例如：陳小姐"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-black text-slate-700">聯絡電話（選填）</label>
                <input
                  value={claimPhone}
                  onChange={(e) => setClaimPhone(e.target.value)}
                  placeholder="例如：9123 4567"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                />
              </div>
              {claimError ? (
                <div className="rounded-xl bg-red-50 px-3 py-2 text-xs font-bold text-red-700">{claimError}</div>
              ) : null}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setClaimTarget(null)}
                  className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-black text-slate-700"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={claiming}
                  className="rounded-xl bg-orange-500 px-5 py-2 text-xs font-black text-white hover:bg-orange-600 disabled:opacity-60"
                >
                  {claiming ? "領取中…" : "確認免費領取"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Issued Voucher Ticket Modal */}
      {issuedTicket ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setIssuedTicket(null)}
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-6 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="text-4xl">{issuedTicket.alreadyClaimed ? "ℹ️🎟️" : "🎉🎟️"}</div>
            <h3 className="mt-2 text-lg font-black text-slate-900">
              {issuedTicket.alreadyClaimed
                ? "你已領取此優惠券（以下為你原有優惠碼）"
                : "領券成功！請截圖保存優惠碼"}
            </h3>
            {issuedTicket.alreadyClaimed ? (
              <p className="mt-1 text-xs font-bold text-amber-800">
                同一會員／電話限領一張，系統唔會重複派發或扣減商戶名額。
              </p>
            ) : null}
            <div className="mt-4 rounded-2xl border-2 border-dashed border-orange-300 bg-orange-50/70 p-4">
              <div className="text-xs font-bold text-orange-800">{issuedTicket.placeName}</div>
              <div className="mt-1 text-base font-black text-slate-900">
                {issuedTicket.couponTitle}（{issuedTicket.discountLabel}）
              </div>
              <div className="mt-3 rounded-xl bg-white px-4 py-3 font-mono text-2xl font-black tracking-widest text-orange-600 shadow-inner">
                {issuedTicket.code}
              </div>
              <div className="mt-2 text-[11px] font-semibold text-slate-600">
                到店向店員出示此優惠碼即可使用
                {issuedTicket.address ? ` · ${issuedTicket.address}` : ""}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIssuedTicket(null)}
              className="mt-5 w-full rounded-2xl bg-slate-900 px-4 py-3 text-xs font-black text-white hover:bg-slate-800"
            >
              好，我已截圖保存
            </button>
          </div>
        </div>
      ) : null}

      <SiteFooter />
    </div>
  );
}
