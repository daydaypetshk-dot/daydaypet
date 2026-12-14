export type MerchantPlanTier = "free" | "pro" | "featured";

export const MERCHANT_PRODUCT_LIMITS: Record<MerchantPlanTier, number | null> = {
  free: 5,
  pro: 30,
  featured: null, // unlimited
};

export type MerchantPlanDef = {
  tier: MerchantPlanTier;
  badge: string;
  name: string;
  priceHkd: number;
  productLimitLabel: string;
  features: string[];
  accent: "slate" | "emerald" | "amber";
};

export const MERCHANT_PLANS: MerchantPlanDef[] = [
  {
    tier: "free",
    badge: "FREE · 基本免費方案",
    name: "🆓 免費認證商戶",
    priceHkd: 0,
    productLimitLabel: "最多上架 5 件產品",
    features: [
      "獲得「已認證商戶」徽章",
      "自助更新營業時間、電話、網站與簡介",
      "以診所／商戶官方名義回覆用戶評論",
      "🛍️ 可上架最多 5 件產品／服務",
      "唔抽佣、唔使年付、免信用卡",
    ],
    accent: "slate",
  },
  {
    tier: "pro",
    badge: "PRO · 進階推廣方案",
    name: "⭐ Pro 專業商戶版",
    priceHkd: 198,
    productLimitLabel: "最多上架 30 件產品",
    features: [
      "包含免費認證版全部功能",
      "🛍️ 商戶 E-Shop 櫥窗（最多 30 件產品／套餐，WhatsApp 落單或導流自家網店）",
      "🎁 專屬「會員優惠橫幅」吸引預約轉化",
      "優先顯示、網上預約按鈕與專科標籤",
      "🎟️ 支援優惠券推廣（唔抽佣、唔使年付）",
    ],
    accent: "emerald",
  },
  {
    tier: "featured",
    badge: "FEATURED · 列表置頂方案",
    name: "👑 精選置頂推廣版",
    priceHkd: 398,
    productLimitLabel: "無限件產品上架",
    features: [
      "包含 Pro 專業商戶版全部功能",
      "🛍️ 商戶 E-Shop 無限件產品／服務上架",
      "🔝 分區及分類列表「置頂優先排序」",
      "👑 金色「精選推薦商戶」徽章搶眼曝光",
      "唔抽佣、唔使年付，按月靈活續期",
    ],
    accent: "amber",
  },
];
