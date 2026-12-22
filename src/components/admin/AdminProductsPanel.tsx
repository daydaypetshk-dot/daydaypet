"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type AdminProductRow = {
  id: string;
  place_id: string;
  title: string;
  description: string | null;
  category: string | null;
  price_hkd: number | null;
  image_url: string | null;
  is_active: boolean;
  created_at: string;
  place: {
    id: string;
    name: string;
    district: string | null;
    plan_tier: string | null;
  } | null;
};

type AdminCouponRow = {
  id: string;
  place_id: string;
  title: string;
  description: string | null;
  discount_text: string | null;
  coupon_code: string | null;
  is_active: boolean;
  max_claims: number | null;
  claimed_count: number | null;
  expires_at: string | null;
  created_at: string;
  place: {
    id: string;
    name: string;
    district: string | null;
    plan_tier: string | null;
  } | null;
};

type DeleteTarget =
  | { kind: "product"; id: string; merchantName: string; itemTitle: string }
  | { kind: "coupon"; id: string; merchantName: string; itemTitle: string };

export default function AdminProductsPanel({
  visible,
  showToast,
}: {
  visible: boolean;
  showToast: (msg: string, tone?: "error" | "success") => void;
}) {
  const [subTab, setSubTab] = useState<"products" | "coupons">("products");
  const [products, setProducts] = useState<AdminProductRow[]>([]);
  const [coupons, setCoupons] = useState<AdminCouponRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [prodRes, coupRes] = await Promise.all([
        fetch("/api/admin/products", { cache: "no-store" }),
        fetch("/api/admin/coupons", { cache: "no-store" }),
      ]);
      const prodJson = (await prodRes.json().catch(() => ({}))) as {
        items?: AdminProductRow[];
        error?: string;
      };
      const coupJson = (await coupRes.json().catch(() => ({}))) as {
        items?: AdminCouponRow[];
        error?: string;
      };
      if (!prodRes.ok) throw new Error(prodJson.error || "載入全站市集商品失敗");
      if (!coupRes.ok) throw new Error(coupJson.error || "載入全站優惠券失敗");
      setProducts(Array.isArray(prodJson.items) ? prodJson.items : []);
      setCoupons(Array.isArray(coupJson.items) ? coupJson.items : []);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "載入失敗", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (visible) {
      void loadAll();
    }
  }, [visible, loadAll]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => {
      const hay = [p.title, p.description, p.category, p.place?.name, p.place?.district]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [products, search]);

  const filteredCoupons = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return coupons;
    return coupons.filter((c) => {
      const hay = [c.title, c.description, c.discount_text, c.coupon_code, c.place?.name, c.place?.district]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [coupons, search]);

  if (!visible) return null;

  const handleToggleProduct = async (item: AdminProductRow) => {
    setBusyId(item.id);
    try {
      const nextActive = !item.is_active;
      const res = await fetch("/api/admin/products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, is_active: nextActive }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || "更新狀態失敗");
      setProducts((prev) =>
        prev.map((p) => (p.id === item.id ? { ...p, is_active: nextActive } : p)),
      );
      showToast(nextActive ? `✅ 已重新上架「${item.title}」` : `⏸️ 已下架「${item.title}」`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "更新狀態失敗", "error");
    } finally {
      setBusyId("");
    }
  };

  const handleToggleCoupon = async (item: AdminCouponRow) => {
    setBusyId(item.id);
    try {
      const nextActive = !item.is_active;
      const res = await fetch("/api/admin/coupons", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, is_active: nextActive }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || "更新優惠券狀態失敗");
      setCoupons((prev) =>
        prev.map((c) => (c.id === item.id ? { ...c, is_active: nextActive } : c)),
      );
      showToast(nextActive ? `✅ 已恢復優惠券「${item.title}」` : `⏸️ 已暫停優惠券「${item.title}」`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "更新優惠券狀態失敗", "error");
    } finally {
      setBusyId("");
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      const endpoint =
        deleteTarget.kind === "product"
          ? `/api/admin/products?id=${encodeURIComponent(deleteTarget.id)}`
          : `/api/admin/coupons?id=${encodeURIComponent(deleteTarget.id)}`;
      const res = await fetch(endpoint, { method: "DELETE" });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || "刪除失敗");

      if (deleteTarget.kind === "product") {
        setProducts((prev) => prev.filter((p) => p.id !== deleteTarget.id));
        showToast(`🗑️ 已永久刪除「${deleteTarget.merchantName}」商品「${deleteTarget.itemTitle}」`, "success");
      } else {
        setCoupons((prev) => prev.filter((c) => c.id !== deleteTarget.id));
        showToast(`🗑️ 已永久刪除「${deleteTarget.merchantName}」優惠券「${deleteTarget.itemTitle}」`, "success");
      }
      setDeleteTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "刪除失敗", "error");
    } finally {
      setBusyId("");
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h2 className="text-lg font-black text-slate-900">🛍️ 全站市集商品與優惠券管理</h2>
          <p className="mt-1 text-xs text-slate-500">
            管理員可搜尋全站所有商戶商品、免費試食及優惠券，隨時下架、恢復或永久刪除。
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          {loading ? "讀取中…" : "🔄 重新整理"}
        </button>
      </div>

      {/* Sub-tabs + Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubTab("products")}
            className={[
              "min-h-[42px] rounded-2xl px-4 py-2 text-sm font-black transition",
              subTab === "products"
                ? "bg-slate-900 text-white shadow-sm"
                : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50",
            ].join(" ")}
          >
            🛍️ 市集商品 ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("coupons")}
            className={[
              "min-h-[42px] rounded-2xl px-4 py-2 text-sm font-black transition",
              subTab === "coupons"
                ? "bg-slate-900 text-white shadow-sm"
                : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50",
            ].join(" ")}
          >
            🎟️ 全站優惠券 ({coupons.length})
          </button>
        </div>

        <div className="relative w-full sm:w-80">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              subTab === "products"
                ? "搜尋商戶名、產品名、QA..."
                : "搜尋商戶名、優惠券名、優惠碼..."
            }
            className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-2.5 pr-9 text-sm text-slate-800 shadow-sm outline-none focus:border-sky-500"
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              ✕
            </button>
          ) : null}
        </div>
      </div>

      {/* Products List */}
      {subTab === "products" ? (
        <div className="space-y-3">
          {loading && products.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              載入全站商品中…
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm font-semibold text-slate-500">
              {search ? `搵唔到符合「${search}」嘅市集商品` : "暫時未有任何市集商品"}
            </div>
          ) : (
            filteredProducts.map((p) => {
              const merchantName = p.place?.name || "（未綁定商戶）";
              return (
                <div
                  key={p.id}
                  className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      {p.image_url ? (
                        <img
                          src={p.image_url}
                          alt={p.title}
                          className="h-16 w-16 shrink-0 rounded-2xl object-cover ring-1 ring-slate-200"
                        />
                      ) : (
                        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-2xl">
                          🛍️
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-black text-slate-900">{p.title}</span>
                          <span
                            className={[
                              "rounded-full px-2.5 py-0.5 text-xs font-black",
                              p.is_active
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-slate-200 text-slate-700",
                            ].join(" ")}
                          >
                            {p.is_active ? "已上架" : "已下架"}
                          </span>
                          {p.category ? (
                            <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-bold text-sky-800">
                              {p.category}
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-1 text-xs font-bold text-slate-600">
                          🏪 商戶：{merchantName}
                          {p.place?.district ? `（${p.place.district}）` : ""}
                          {" ｜ "}
                          {p.price_hkd && p.price_hkd > 0 ? `HK$${p.price_hkd}` : "免費／試食"}
                        </div>
                        {p.description ? (
                          <div className="mt-1 line-clamp-2 text-xs text-slate-500">
                            {p.description}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1 sm:shrink-0 sm:pt-0">
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() => void handleToggleProduct(p)}
                        className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-black text-slate-800 hover:bg-slate-50 disabled:opacity-60"
                      >
                        {p.is_active ? "⏸️ 下架" : "▶️ 重新上架"}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === p.id}
                        onClick={() =>
                          setDeleteTarget({
                            kind: "product",
                            id: p.id,
                            merchantName,
                            itemTitle: p.title,
                          })
                        }
                        className="min-h-[40px] rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-black text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                      >
                        🗑️ 永久刪除
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        /* Coupons List */
        <div className="space-y-3">
          {loading && coupons.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              載入全站優惠券中…
            </div>
          ) : filteredCoupons.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm font-semibold text-slate-500">
              {search ? `搵唔到符合「${search}」嘅優惠券` : "暫時未有任何優惠券"}
            </div>
          ) : (
            filteredCoupons.map((c) => {
              const merchantName = c.place?.name || "（未綁定商戶）";
              return (
                <div
                  key={c.id}
                  className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-black text-slate-900">{c.title}</span>
                        <span
                          className={[
                            "rounded-full px-2.5 py-0.5 text-xs font-black",
                            c.is_active
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-200 text-slate-700",
                          ].join(" ")}
                        >
                          {c.is_active ? "生效中" : "已暫停"}
                        </span>
                        {c.discount_text ? (
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-black text-amber-900">
                            {c.discount_text}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-1 text-xs font-bold text-slate-600">
                        🏪 商戶：{merchantName}
                        {c.coupon_code ? ` ｜ 優惠碼：${c.coupon_code}` : ""}
                        {typeof c.claimed_count === "number"
                          ? ` ｜ 已領：${c.claimed_count}${c.max_claims ? ` / ${c.max_claims}` : ""}`
                          : ""}
                      </div>
                      {c.description ? (
                        <div className="mt-1 text-xs text-slate-500">{c.description}</div>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1 sm:shrink-0 sm:pt-0">
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() => void handleToggleCoupon(c)}
                        className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-black text-slate-800 hover:bg-slate-50 disabled:opacity-60"
                      >
                        {c.is_active ? "⏸️ 暫停" : "▶️ 恢復"}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={() =>
                          setDeleteTarget({
                            kind: "coupon",
                            id: c.id,
                            merchantName,
                            itemTitle: c.title,
                          })
                        }
                        className="min-h-[40px] rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-black text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                      >
                        🗑️ 永久刪除
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Confirmation Modal */}
      {deleteTarget ? (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-black text-rose-700">
              🗑️ 確認永久刪除{deleteTarget.kind === "product" ? "市集商品" : "優惠券"}？
            </h3>
            <div className="mt-3 space-y-1.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-950">
              <div>
                <span className="font-bold">所屬商戶：</span>
                <span className="font-black">{deleteTarget.merchantName}</span>
              </div>
              <div>
                <span className="font-bold">
                  {deleteTarget.kind === "product" ? "產品名稱：" : "優惠券名稱："}
                </span>
                <span className="font-black">{deleteTarget.itemTitle}</span>
              </div>
            </div>
            <p className="mt-3 text-xs font-semibold text-slate-600">
              刪除後將立即從前台市集／優惠券專區移除，且無法復原。
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[42px] rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700"
              >
                取消
              </button>
              <button
                type="button"
                disabled={busyId === deleteTarget.id}
                onClick={() => void handleConfirmDelete()}
                className="min-h-[42px] rounded-xl bg-rose-600 px-4 py-2 text-xs font-black text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {busyId === deleteTarget.id ? "刪除中…" : "確認永久刪除"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
