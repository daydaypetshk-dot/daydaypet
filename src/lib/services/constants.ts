export type PetServiceCategory =
  | "insurance"
  | "transport"
  | "sitting"
  | "mobile_care"
  | "relocation"
  | "courses"
  | "pet-communication"
  | "online-shop"
  | "other";

export type PetServiceItem = {
  id: string;
  category: PetServiceCategory;
  name: string;
  tagline: string | null;
  description: string | null;
  service_areas: string[];
  highlights: string[];
  price_note: string | null;
  phone: string | null;
  whatsapp: string | null;
  website_url: string | null;
  image_url: string | null;
  is_featured: boolean;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export const PET_SERVICE_CATEGORIES: Array<{
  key: PetServiceCategory;
  label: string;
  shortLabel: string;
  icon: string;
  description: string;
}> = [
  {
    key: "insurance",
    label: "寵物保險",
    shortLabel: "寵物保險",
    icon: "🛡️",
    description: "醫療門診、手術危疾、第三者責任保障計劃",
  },
  {
    key: "transport",
    label: "寵物交通 / Call 車",
    shortLabel: "寵物交通",
    icon: "🚗",
    description: "Pet Taxi、睇醫生專車、24 小時緊急接送",
  },
  {
    key: "sitting",
    label: "上門保姆及遛狗",
    shortLabel: "上門保姆",
    icon: "🏡",
    description: "旅行上門餵貓、代放狗、陪玩及上門餵藥護理",
  },
  {
    key: "mobile_care",
    label: "上門美容及訓練",
    shortLabel: "上門美容/訓練",
    icon: "✨",
    description: "免外出壓力上門沖涼剪毛、一對一上門行為訓練",
  },
  {
    key: "relocation",
    label: "寵物移民及跨境接送",
    shortLabel: "寵物移民",
    icon: "✈️",
    description: "移民檢疫文件代辦、機場接送、中港跨境專車",
  },
  {
    key: "courses",
    label: "寵物相關課程",
    shortLabel: "寵物課程",
    icon: "🎓",
    description: "寵物服裝製作、美容護理、急救、行為訓練等進修及實習課程",
  },
  {
    key: "pet-communication",
    label: "寵物傳心",
    shortLabel: "寵物傳心",
    icon: "🐾",
    description: "遙距動物傳心、即時動物溝通及走失動物傳心協助",
  },
  {
    key: "online-shop",
    label: "網上寵物店",
    shortLabel: "網上寵物店",
    icon: "🛒",
    description: "無實體門市之香港網上寵物用品、糧食、零食及專門店",
  },
  {
    key: "other",
    label: "其他預約服務",
    shortLabel: "其他服務",
    icon: "📋",
    description: "寵物營養諮詢、上門獸醫、活動包場及其他專屬服務",
  },
];

export const PET_SERVICE_CATEGORY_MAP = Object.fromEntries(
  PET_SERVICE_CATEGORIES.map((c) => [c.key, c]),
) as Record<PetServiceCategory, (typeof PET_SERVICE_CATEGORIES)[number]>;

export function isValidPetServiceCategory(value: unknown): value is PetServiceCategory {
  return typeof value === "string" && value in PET_SERVICE_CATEGORY_MAP;
}

export function buildWhatsAppUrl(raw: string | null | undefined, serviceName?: string): string | null {
  const digits = String(raw ?? "").replace(/[^\d]/g, "");
  if (!digits) return null;
  const fullNumber = digits.length === 8 ? `852${digits}` : digits;
  const text = serviceName
    ? `?text=${encodeURIComponent(`你好，我喺「日日寵 DayDayPet」見到「${serviceName}」，想查詢詳情及報價。`)}`
    : "";
  return `https://wa.me/${fullNumber}${text}`;
}
