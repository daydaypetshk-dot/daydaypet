"use client";

import { useEffect, useState } from "react";

import type { MerchantProductRow } from "@/app/api/merchant/products/route";
import { trackGuidePlaceEvent } from "@/lib/analytics/track-place";

type Props = {
  placeId: string;
  placeName: string;
  planTier?: "free" | "pro" | "featured";
  fallbackPhone?: string;
};

function buildWhatsAppOrderHref(rawPhone: string, placeName: string, item: MerchantProductRow) {
  const digits = rawPhone.replace(/\D/g, "");
  if (!digits) return "";
  const fullNumber = digits.length === 8 ? `852${digits}` : digits;
  const priceLabel = `HK$${Number(item.price_hkd).toLocaleString("en-HK")}`;
  const text = `你好！我喺「日日寵 DayDayPet」見到「${placeName}」嘅【${item.title}】（${priceLabel}），想查詢／落單，唔該晒！`;
  return `https://wa.me/${fullNumber}?text=${encodeURIComponent(text)}`;
}

export default function GuidePlaceShopSection({
  placeId,
  placeName,
  planTier = "free",
  fallbackPhone = "",
}: Props) {
  const enabled = planTier === "pro" || planTier === "featured";
  const [items, setItems] = useState<MerchantProductRow[]>([]);

  useEffect(() => {
    if (!enabled || !placeId) return;
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch(`/api/merchant/products?placeId=${encodeURIComponent(placeId)}`, {
          cache: "no-store",
        });
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          items?: MerchantProductRow[];
        } | null;
        if (!cancelled && res.ok && json?.ok && Array.isArray(json.items)) {
          setItems(json.items);
        }
      } catch {
        // ignore
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [enabled, placeId]);

  if (!enabled || items.length === 0) return null;

  return (
    <section className="mt-7 rounded-3xl border border-orange-200/80 bg-gradient-to-b from-orange-50/70 via-orange-50/15 to-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-orange-100 pb-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-full bg-orange-500 px-3 py-0.5 text-xs font-black text-white shadow-sm">
            🛍️ 商戶 E-Shop
          </span>
          <h3 className="text-lg font-black text-slate-900">精選商品與服務套餐</h3>
        </div>
        <span className="text-xs font-bold text-slate-500">共 {items.length} 項精選</span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {items.map((item) => {
          const waHref = buildWhatsAppOrderHref(
            item.whatsapp_number || fallbackPhone,
            placeName,
            item,
          );
          const hasDiscount =
            item.original_price_hkd != null && Number(item.original_price_hkd) > Number(item.price_hkd);

          return (
            <div
              key={item.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm transition hover:border-orange-300 hover:shadow-md"
            >
              {item.image_url ? (
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100">
                  <img
                    src={item.image_url}
                    alt={item.title}
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                  {item.badge_text ? (
                    <span className="absolute left-2.5 top-2.5 rounded-full bg-orange-500 px-2.5 py-0.5 text-[11px] font-black text-white shadow-sm">
                      {item.badge_text}
                    </span>
                  ) : null}
                </div>
              ) : item.badge_text ? (
                <div className="px-4 pt-3">
                  <span className="inline-flex rounded-full bg-orange-100 px-2.5 py-0.5 text-[11px] font-black text-orange-800">
                    {item.badge_text}
                  </span>
                </div>
              ) : null}

              <div className="flex flex-1 flex-col p-4">
                <div className="text-base font-black text-slate-900">{item.title}</div>
                {item.description ? (
                  <p className="mt-1 line-clamp-2 flex-1 text-xs font-medium leading-relaxed text-slate-600">
                    {item.description}
                  </p>
                ) : (
                  <div className="flex-1" />
                )}

                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-lg font-black text-orange-600">
                    HK${Number(item.price_hkd).toLocaleString("en-HK")}
                  </span>
                  {hasDiscount ? (
                    <span className="text-xs font-semibold text-slate-400 line-through">
                      HK${Number(item.original_price_hkd).toLocaleString("en-HK")}
                    </span>
                  ) : null}
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {item.purchase_url ? (
                    <a
                      href={item.purchase_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => trackGuidePlaceEvent(placeId, "shop_click")}
                      className="flex-1 rounded-xl bg-orange-500 px-3 py-2 text-center text-xs font-black text-white shadow-sm transition hover:bg-orange-600"
                    >
                      🛒 前往網店購買 ↗
                    </a>
                  ) : null}
                  {waHref ? (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => trackGuidePlaceEvent(placeId, "whatsapp_order")}
                      className="flex-1 rounded-xl bg-emerald-600 px-3 py-2 text-center text-xs font-black text-white shadow-sm transition hover:bg-emerald-700"
                    >
                      💬 WhatsApp 落單
                    </a>
                  ) : null}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
