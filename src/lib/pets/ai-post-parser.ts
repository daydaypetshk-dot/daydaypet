import { randomUUID } from "node:crypto";

import {
  normalizeContactIdentity,
  syncIdentityWithCaseType,
  type ContactIdentityType,
} from "@/lib/pets/contact-identity";
import type { PetInsert } from "@/lib/pets/db";

type PetCaseType = PetInsert["case_type"];
type PetType = PetInsert["pet_type"];
import { DISTRICTS_HK, normalizeDistrict } from "@/lib/pets/district";
import { supabaseAdmin } from "@/lib/supabase/admin";

const PET_IMAGES_BUCKET = "pet-images";
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const HK_DISTRICTS_ONLY = DISTRICTS_HK.filter((d) => d !== "全港");

export type AiPostParseInput = {
  text: string;
  sourceUrl?: string | null;
  imageUrl?: string | null;
  postedAt?: string | null;
  groupName?: string | null;
  hintKind?: string | null;
};

export type ParsedPetPost = {
  is_relevant: boolean;
  reject_reason: string | null;
  pet_name: string;
  pet_type: PetType;
  breed: string | null;
  case_type: PetCaseType;
  source_type: ContactIdentityType;
  district: string | null;
  location: string;
  lost_time: string;
  features: string;
  phone: string;
  usedAi: boolean;
  fallbackReason?: string | null;
};

function sanitizeText(value: unknown, maxLen = 1000): string {
  const s = String(value ?? "").trim();
  return s.length > maxLen ? s.slice(0, maxLen).trim() : s;
}

function extractHongKongPhone(text: string): string {
  const normalized = text.replace(/[\u200b-\u200d\uFEFF]/g, " ");
  const m = normalized.match(/(?:\+?852[\s-]?)?([2-9]\d{3})[\s-]?(\d{4})\b/);
  if (!m) return "";
  return `${m[1]} ${m[2]}`;
}

function inferDistrictFromText(text: string): string | null {
  const direct = normalizeDistrict(text);
  if (direct && direct !== "全港") return direct;

  const areaHints: Array<[string, string[]]> = [
    ["油尖旺區", ["旺角", "太子", "大角咀", "尖沙咀", "佐敦", "油麻地", "奧運", "柯士甸"]],
    ["深水埗區", ["深水埗", "長沙灣", "荔枝角", "美孚", "石硤尾", "南昌"]],
    ["九龍城區", ["九龍城", "紅磡", "土瓜灣", "何文田", "九龍塘", "啟德", "黃埔"]],
    ["黃大仙區", ["黃大仙", "鑽石山", "慈雲山", "新蒲崗", "樂富", "彩虹", "牛池灣"]],
    ["觀塘區", ["觀塘", "九龍灣", "牛頭角", "藍田", "油塘", "秀茂坪", "茶果嶺"]],
    ["中西區", ["中環", "上環", "西環", "堅尼地城", "西營盤", "金鐘", "半山", "山頂"]],
    ["灣仔區", ["灣仔", "銅鑼灣", "跑馬地", "大坑", "天后"]],
    ["東區", ["北角", "鰂魚涌", "太古", "西灣河", "筲箕灣", "柴灣", "小西灣", "炮台山", "杏花邨"]],
    ["南區", ["香港仔", "鴨脷洲", "黃竹坑", "薄扶林", "赤柱", "淺水灣", "海怡"]],
    ["荃灣區", ["荃灣", "深井", "青龍頭", "馬灣", "梨木樹"]],
    ["葵青區", ["葵涌", "葵芳", "葵興", "青衣", "荔景", "石蔭"]],
    ["沙田區", ["沙田", "大圍", "馬鞍山", "火炭", "石門", "烏溪沙", "第一城"]],
    ["西貢區", ["西貢", "將軍澳", "坑口", "寶琳", "調景嶺", "康城", "清水灣"]],
    ["大埔區", ["大埔", "太和", "大尾篤", "白石角"]],
    ["北區", ["上水", "粉嶺", "沙頭角", "打鼓嶺"]],
    ["元朗區", ["元朗", "天水圍", "錦田", "錦上路", "洪水橋", "流浮山", "八鄉", "落馬洲"]],
    ["屯門區", ["屯門", "兆康", "黃金海岸", "藍地", "蝴蝶灣"]],
    ["離島區", ["東涌", "大嶼山", "梅窩", "長洲", "南丫島", "坪洲", "愉景灣", "大澳"]],
  ];

  for (const [district, hints] of areaHints) {
    if (hints.some((h) => text.includes(h))) return district;
  }
  return null;
}

function normalizePetType(value: unknown, fallbackText: string): PetType {
  const raw = String(value ?? "").trim().toLowerCase();
  if (raw === "cat" || raw === "dog" || raw === "bird" || raw === "other") return raw;
  const t = fallbackText.toLowerCase();
  if (t.includes("貓") || t.includes("cat") || t.includes("kitten")) return "cat";
  if (t.includes("狗") || t.includes("犬") || t.includes("dog") || t.includes("puppy")) return "dog";
  if (t.includes("鸚鵡") || t.includes("雀") || t.includes("鳥") || t.includes("bird") || t.includes("parrot")) return "bird";
  return "other";
}

function normalizeCaseType(value: unknown, fallbackText: string): PetCaseType {
  const raw = String(value ?? "").trim().toLowerCase();
  if (raw === "lost" || raw === "spotted_unrescued" || raw === "found_rescued") return raw;
  const t = fallbackText.toLowerCase();
  if (["已救起", "已帶返", "暫托", "執到", "拾獲", "已安置", "rescued"].some((k) => t.includes(k))) {
    return "found_rescued";
  }
  if (["目擊", "見到", "發現", "流浪", "spotted", "seen"].some((k) => t.includes(k)) && !t.includes("走失")) {
    return "spotted_unrescued";
  }
  return "lost";
}

function normalizeSourceType(value: unknown, caseType: PetCaseType): ContactIdentityType {
  const raw = String(value ?? "").trim();
  if (raw === "repost_owner" || raw === "repost_sighting" || raw === "rescued_finder" || raw === "owner" || raw === "sighting") {
    return syncIdentityWithCaseType(normalizeContactIdentity(raw, caseType), caseType);
  }
  if (caseType === "found_rescued") return "rescued_finder";
  if (caseType === "spotted_unrescued") return "repost_sighting";
  return "repost_owner";
}

function normalizeLostTime(value: unknown, postedAt?: string | null): string {
  const raw = String(value ?? "").trim();
  if (raw) {
    const parsed = new Date(raw);
    if (Number.isFinite(parsed.getTime())) return parsed.toISOString();
    return raw;
  }
  if (postedAt) {
    const parsed = new Date(postedAt);
    if (Number.isFinite(parsed.getTime())) return parsed.toISOString();
  }
  return new Date().toISOString();
}

function ruleBasedParsePetPost(input: AiPostParseInput, fallbackReason?: string): ParsedPetPost {
  const text = sanitizeText(input.text, 4000);
  const lower = text.toLowerCase();

  const resolvedHints = ["已尋回", "已返屋企", "搵返喇", "已經搵返", "已回家", "安全回家", "reunited", "found safe"];
  const irrelevantHints = ["領養", "待領養", "搵家", "出售", "代購", "團購", "招聘", "徵求", "貓糧轉讓", "狗糧轉讓"];
  const relevantHints = ["走失", "遺失", "失貓", "失狗", "失雀", "尋貓", "尋狗", "尋雀", "目擊", "拾獲", "執到", "救起", "lost", "missing", "spotted"];

  if (resolvedHints.some((k) => lower.includes(k))) {
    return {
      is_relevant: false,
      reject_reason: "帖文顯示毛孩已尋回／安全回家",
      pet_name: "（未命名）",
      pet_type: normalizePetType("", text),
      breed: null,
      case_type: "lost",
      source_type: "repost_owner",
      district: inferDistrictFromText(text),
      location: inferDistrictFromText(text) || "",
      lost_time: normalizeLostTime("", input.postedAt),
      features: text.slice(0, 300),
      phone: extractHongKongPhone(text),
      usedAi: false,
      fallbackReason: fallbackReason ?? null,
    };
  }

  const hasRelevant = relevantHints.some((k) => lower.includes(k));
  const hasIrrelevant = irrelevantHints.some((k) => lower.includes(k));

  if (!hasRelevant && hasIrrelevant) {
    return {
      is_relevant: false,
      reject_reason: "非走失／目擊求助帖文（疑為領養或買賣帖）",
      pet_name: "（未命名）",
      pet_type: normalizePetType("", text),
      breed: null,
      case_type: "lost",
      source_type: "repost_owner",
      district: inferDistrictFromText(text),
      location: inferDistrictFromText(text) || "",
      lost_time: normalizeLostTime("", input.postedAt),
      features: text.slice(0, 300),
      phone: extractHongKongPhone(text),
      usedAi: false,
      fallbackReason: fallbackReason ?? null,
    };
  }

  const petType = normalizePetType("", text);
  const caseType = normalizeCaseType("", text);
  const district = inferDistrictFromText(text);
  const speciesWord = petType === "cat" ? "貓" : petType === "dog" ? "狗" : petType === "bird" ? "雀鳥" : "毛孩";
  const caseWord = caseType === "lost" ? "走失" : caseType === "found_rescued" ? "已救起" : "目擊";
  const firstLine = text.split(/\r?\n/)[0]?.trim() || "";
  const inferredName = firstLine.length > 0 && firstLine.length <= 24 ? firstLine : `${caseWord}${speciesWord}`;

  return {
    is_relevant: hasRelevant || text.length >= 10,
    reject_reason: hasRelevant || text.length >= 10 ? null : "未能辨識為香港走失或目擊寵物求助帖文",
    pet_name: inferredName,
    pet_type: petType,
    breed: null,
    case_type: caseType,
    source_type: normalizeSourceType("", caseType),
    district,
    location: district || "",
    lost_time: normalizeLostTime("", input.postedAt),
    features: text.slice(0, 400),
    phone: extractHongKongPhone(text),
    usedAi: false,
    fallbackReason: fallbackReason ?? null,
  };
}

/**
 * Parses a raw Facebook/Threads pet post using Gemini structured JSON output (with rule-based fallback).
 */
export async function parsePetPostWithAi(input: AiPostParseInput): Promise<ParsedPetPost> {
  const text = sanitizeText(input.text, 4000);
  if (!text) {
    return {
      is_relevant: false,
      reject_reason: "帖文內容為空",
      pet_name: "（未命名）",
      pet_type: "other",
      breed: null,
      case_type: "lost",
      source_type: "repost_owner",
      district: null,
      location: "",
      lost_time: normalizeLostTime("", input.postedAt),
      features: "",
      phone: "",
      usedAi: false,
    };
  }

  const apiKey = String(process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return ruleBasedParsePetPost(input, "尚未設定 GEMINI_API_KEY，已使用規則模式解析");
  }

  const model = String(process.env.GEMINI_MODEL || "gemini-2.5-flash").trim();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const systemPrompt = [
    "你是香港「日日寵」尋寵平台的專業資料審核助手，請把以下社交媒體（Facebook/Threads）帖文解析為嚴格 JSON。",
    "任務規則：",
    "1. 判斷 is_relevant（boolean）：只接受「香港」正在進行中的寵物走失、街頭目擊、或已救起待尋主人的求助帖。",
    "   - 若是領養/搵家、廣告、買賣、閒聊、寵物醫療詢問、非香港地區、或已註明「已尋回/已返屋企/已安全回家」，is_relevant 必須為 false，並在 reject_reason 寫簡短繁體中文原因。",
    "   - 【重要】若是街頭目擊（sighting）帖文，即使「未救起」、「已離開現場」、「冇現時安全安置位置」、「資料較少」或「沒有相片」，只要帖文有文字內容且與寵物目擊相關，is_relevant 必須為 true（case_type 設為 spotted_unrescued），交由管理員喺後台決定批定拒，切勿因上述理由拒絕。",
    "2. pet_type 必須為以下之一：cat、dog、bird、other。",
    "3. case_type 必須為以下之一：lost（走失）、spotted_unrescued（目擊但未救起）、found_rescued（已救起／已安置待尋主人）。",
    "4. source_type 必須為以下之一：repost_owner（轉貼主人尋寵）、repost_sighting（轉貼路人目擊）、rescued_finder（已救起待尋主）。",
    `5. district 必須嚴格從香港 18 區選擇（或 null）：${HK_DISTRICTS_ONLY.join("、")}。`,
    "6. location 填寫最適合香港地圖定位的簡明地點（例如「旺角朗豪坊附近」「將軍澳寶琳邨」）。",
    "7. pet_name 填寫寵物名字；如帖文沒寫名字，請用簡短稱呼（例如「走失橘貓」「目擊柴犬」）。",
    "8. breed 填寫繁體中文品種名稱（例如「唐貓 / 家貓」「柴犬」「玄鳳鸚鵡」），未知則為 null。",
    "9. features 用繁體中文簡潔整理毛色、性別、頸圈、晶片、特徵、酬金等重點（最多 250 字）。",
    "10. phone 抽出香港 8 位聯絡電話（格式如 9123 4567），沒有則回傳空字串。",
    "11. lost_time 若帖文有明確日期時間請轉為 ISO 8601（香港時區 +08:00）；若無則沿用帖文發佈時間或回傳空字串。",
    "回傳格式必須是單一 JSON 物件，欄位包含：is_relevant, reject_reason, pet_name, pet_type, breed, case_type, source_type, district, location, lost_time, features, phone。",
  ].join("\n");

  const userContent = [
    input.groupName ? `群組名稱：${input.groupName}` : "",
    input.postedAt ? `帖文發佈時間：${input.postedAt}` : "",
    input.sourceUrl ? `原帖連結：${input.sourceUrl}` : "",
    `帖文內容：\n${text}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: `${systemPrompt}\n\n---\n\n${userContent}` }],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return ruleBasedParsePetPost(input, `Gemini API 錯誤 (${res.status}) ${errText.slice(0, 120)}`.trim());
    }

    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(cleaned) as Record<string, unknown>;

    const petType = normalizePetType(parsed.pet_type, text);
    const caseType = normalizeCaseType(parsed.case_type, text);
    const sourceType = normalizeSourceType(parsed.source_type, caseType);
    const rawDistrict = sanitizeText(parsed.district, 32);
    const normalizedDistrict =
      (rawDistrict ? normalizeDistrict(rawDistrict) : null) ?? inferDistrictFromText(`${sanitizeText(parsed.location, 120)} ${text}`);
    const district = normalizedDistrict && normalizedDistrict !== "全港" ? normalizedDistrict : null;
    const location = sanitizeText(parsed.location, 200) || district || "";
    const phone = sanitizeText(parsed.phone, 40) || extractHongKongPhone(text);
    const petName = sanitizeText(parsed.pet_name, 80) || "（未命名）";
    const breed = sanitizeText(parsed.breed, 80) || null;
    const features = sanitizeText(parsed.features, 600) || text.slice(0, 300);
    const isSightingHint =
      String(input.hintKind || "").trim().toLowerCase() === "sighting" ||
      caseType === "spotted_unrescued";
    const rawRejectReason = sanitizeText(parsed.reject_reason, 200);
    const clearlyIrrelevantRe =
      /廣告|買賣|出售|領養|搵家|團購|代購|招聘|無關|閒聊|醫療|非香港|已尋回|已返屋企|安全回家|搵返/;

    let isRelevant = parsed.is_relevant !== false;
    let rejectReason = isRelevant ? null : rawRejectReason || "AI 判定非有效走失／目擊求助帖文";
    let finalCaseType = caseType;
    let finalSourceType = sourceType;

    // For sighting posts, never auto-reject for "not rescued / left scene / no safe location / little info / no photo"
    if (isSightingHint && !isRelevant && !clearlyIrrelevantRe.test(rawRejectReason)) {
      isRelevant = true;
      rejectReason = null;
      finalCaseType = "spotted_unrescued";
      finalSourceType = "repost_sighting";
    }

    return {
      is_relevant: isRelevant,
      reject_reason: rejectReason,
      pet_name: petName,
      pet_type: petType,
      breed,
      case_type: finalCaseType,
      source_type: finalSourceType,
      district,
      location,
      lost_time: normalizeLostTime(parsed.lost_time, input.postedAt),
      features,
      phone,
      usedAi: true,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error || "ai_parse_failed");
    return ruleBasedParsePetPost(input, `AI 解析失敗已改用規則模式：${message}`);
  } finally {
    clearTimeout(timeout);
  }
}

function isInsideHongKong(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= 22.13 && lat <= 22.58 && lng >= 113.8 && lng <= 114.45;
}

const HK_AREA_FALLBACK_COORDS: Array<{ re: RegExp; lat: number; lng: number; label: string }> = [
  // Specific HK sub-areas & landmarks first
  { re: /流浮山/, lat: 22.4685, lng: 113.9845, label: "流浮山" },
  { re: /天水圍/, lat: 22.4596, lng: 114.0022, label: "天水圍" },
  { re: /錦田|錦上路|八鄉|石崗/, lat: 22.4352, lng: 114.0631, label: "錦田" },
  { re: /洪水橋|屏山/, lat: 22.4355, lng: 113.9982, label: "洪水橋" },
  { re: /新田|落馬洲|米埔/, lat: 22.4951, lng: 114.0725, label: "新田" },
  { re: /汀九|深井/, lat: 22.3688, lng: 114.0755, label: "汀九／深井" },
  { re: /青衣/, lat: 22.3526, lng: 114.1055, label: "青衣" },
  { re: /葵芳|葵興|葵涌/, lat: 22.3602, lng: 114.1292, label: "葵涌" },
  { re: /馬鞍山|烏溪沙/, lat: 22.4244, lng: 114.2314, label: "馬鞍山" },
  { re: /大圍/, lat: 22.3731, lng: 114.1784, label: "大圍" },
  { re: /火炭|駿洋/, lat: 22.3955, lng: 114.1981, label: "火炭" },
  { re: /白石角|科學園/, lat: 22.4272, lng: 114.2116, label: "白石角" },
  { re: /將軍澳|坑口|寶琳|調景嶺|康城|日出康城/, lat: 22.3133, lng: 114.2636, label: "將軍澳" },
  { re: /西貢|清水灣|白沙灣/, lat: 22.3814, lng: 114.2705, label: "西貢" },
  { re: /上水|古洞/, lat: 22.5011, lng: 114.1277, label: "上水" },
  { re: /粉嶺|聯和墟/, lat: 22.4922, lng: 114.1422, label: "粉嶺" },
  { re: /藍地|掃管笏|黃金海岸|三聖/, lat: 22.3832, lng: 113.9882, label: "屯門" },
  { re: /尖沙咀|佐敦|天文臺道|柯士甸|西九/, lat: 22.3019, lng: 114.1722, label: "尖沙咀／佐敦" },
  { re: /旺角|太子|大角咀|油麻地/, lat: 22.3193, lng: 114.1694, label: "旺角／油麻地" },
  { re: /深水埗|長沙灣|荔枝角|石硤尾|美孚|南昌/, lat: 22.3324, lng: 114.1566, label: "深水埗／長沙灣" },
  { re: /何文田|紅磡|土瓜灣|九龍城|九龍塘|啟德|黃埔/, lat: 22.3215, lng: 114.1885, label: "九龍城／何文田" },
  { re: /新蒲崗|鑽石山|慈雲山|樂富|牛池灣|彩虹|黃大仙/, lat: 22.3419, lng: 114.1938, label: "黃大仙" },
  { re: /觀塘|牛頭角|九龍灣|藍田|油塘|鯉魚門|秀茂坪/, lat: 22.3133, lng: 114.2258, label: "觀塘" },
  { re: /堅尼地城|西營盤|西環|上環|中環|金鐘|半山|山頂/, lat: 22.2835, lng: 114.1465, label: "中西區" },
  { re: /灣仔|銅鑼灣|跑馬地|大坑|天后/, lat: 22.2775, lng: 114.1782, label: "灣仔／銅鑼灣" },
  { re: /北角|炮台山|鰂魚涌|太古|西灣河|筲箕灣|柴灣|小西灣/, lat: 22.2841, lng: 114.2241, label: "東區" },
  { re: /香港仔|鴨脷洲|黃竹坑|薄扶林|數碼港|赤柱|淺水灣|石澳/, lat: 22.2473, lng: 114.1588, label: "南區" },
  { re: /東涌|大嶼山|愉景灣|梅窩|長洲|南丫島|坪洲/, lat: 22.2892, lng: 113.9412, label: "離島區" },
  // 18 official district names
  { re: /中西區/, lat: 22.2819, lng: 114.158, label: "中西區" },
  { re: /灣仔區/, lat: 22.277, lng: 114.172, label: "灣仔區" },
  { re: /東區/, lat: 22.2841, lng: 114.2241, label: "東區" },
  { re: /南區/, lat: 22.2473, lng: 114.1588, label: "南區" },
  { re: /油尖旺區/, lat: 22.3117, lng: 114.1711, label: "油尖旺區" },
  { re: /深水埗區/, lat: 22.3302, lng: 114.1595, label: "深水埗區" },
  { re: /九龍城區/, lat: 22.3282, lng: 114.1915, label: "九龍城區" },
  { re: /黃大仙區/, lat: 22.3419, lng: 114.1938, label: "黃大仙區" },
  { re: /觀塘區/, lat: 22.3133, lng: 114.2258, label: "觀塘區" },
  { re: /葵青區/, lat: 22.3549, lng: 114.1261, label: "葵青區" },
  { re: /荃灣區|荃灣/, lat: 22.3713, lng: 114.1141, label: "荃灣區" },
  { re: /屯門區|屯門/, lat: 22.3908, lng: 113.9725, label: "屯門區" },
  { re: /元朗區|元朗/, lat: 22.4445, lng: 114.0222, label: "元朗區" },
  { re: /北區/, lat: 22.4947, lng: 114.1381, label: "北區" },
  { re: /大埔區|大埔/, lat: 22.4508, lng: 114.1642, label: "大埔區" },
  { re: /沙田區|沙田/, lat: 22.3871, lng: 114.1953, label: "沙田區" },
  { re: /西貢區/, lat: 22.3814, lng: 114.2705, label: "西貢區" },
  { re: /離島區/, lat: 22.2628, lng: 113.9461, label: "離島區" },
];

function stripVagueLocationWords(raw: string): string {
  return raw
    .replace(/[（(][^）)]*[）)]/g, " ")
    .replace(/(一帶附近|附近一帶|一帶|附近|周邊|周圍|對開|對面|外圍|頭段|尾段|交界處?)/g, " ")
    .replace(/[與及和、/／]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function tryHkGovAlsGeocode(query: string): Promise<{ lat: number; lng: number; label: string } | null> {
  const q = query.trim();
  if (!q) return null;
  try {
    const res = await fetch(`https://www.als.gov.hk/lookup?q=${encodeURIComponent(q)}&n=1`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      SuggestedAddress?: Array<{
        Address?: {
          PremisesAddress?: {
            GeospatialInformation?:
              | { Latitude?: string | number; Longitude?: string | number }
              | Array<{ Latitude?: string | number; Longitude?: string | number }>;
          };
        };
      }>;
    };
    const geoRaw = data?.SuggestedAddress?.[0]?.Address?.PremisesAddress?.GeospatialInformation;
    const geo = Array.isArray(geoRaw) ? geoRaw[0] : geoRaw;
    const lat = Number(geo?.Latitude);
    const lng = Number(geo?.Longitude);
    if (isInsideHongKong(lat, lng)) {
      return { lat, lng, label: q };
    }
  } catch {}
  return null;
}

/**
 * Server-side Hong Kong geocoder:
 * 1) HK Gov official ALS (exact + cleaned vague suffixes)
 * 2) Google Maps Geocoding (if configured)
 * 3) OpenStreetMap Nominatim
 * 4) HK 18-district & sub-area approximate fallback so SOS cases reliably appear on map
 */
export async function geocodeHongKongServer(
  location: string,
  district?: string | null,
): Promise<{ lat: number; lng: number; label: string; approximate?: boolean } | null> {
  const cleanLocation = location.trim();
  const cleanDistrict = String(district ?? "").trim();
  const simplifiedLocation = stripVagueLocationWords(cleanLocation);

  if (!cleanLocation && !cleanDistrict) return null;

  // 1) Try HK Gov ALS (fast, free, official HK address database)
  const alsCandidates = Array.from(
    new Set([cleanLocation, simplifiedLocation, simplifiedLocation.split(" ")[0]].filter((s) => s && s.length >= 2)),
  );
  for (const candidate of alsCandidates) {
    const als = await tryHkGovAlsGeocode(candidate);
    if (als) return als;
  }

  // 2) Try Google Maps Geocoding if key is configured
  const query = [
    simplifiedLocation || cleanLocation,
    cleanDistrict && !(simplifiedLocation || cleanLocation).includes(cleanDistrict) ? cleanDistrict : "",
    "Hong Kong",
  ]
    .filter(Boolean)
    .join(", ");

  const googleKey = String(process.env.GOOGLE_MAPS_API_KEY || "").trim();
  if (googleKey) {
    try {
      const params = new URLSearchParams({
        address: query,
        key: googleKey,
        region: "hk",
        language: "zh-HK",
      });
      const res = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as {
          results?: Array<{ formatted_address?: string; geometry?: { location?: { lat?: number; lng?: number } } }>;
        };
        const first = json.results?.[0];
        const lat = Number(first?.geometry?.location?.lat);
        const lng = Number(first?.geometry?.location?.lng);
        if (isInsideHongKong(lat, lng)) {
          return { lat, lng, label: first?.formatted_address || cleanLocation || cleanDistrict };
        }
      }
    } catch {}
  }

  // 3) Try OpenStreetMap Nominatim
  try {
    const nomQuery = simplifiedLocation || cleanLocation || cleanDistrict;
    const params = new URLSearchParams({
      q: `${nomQuery} 香港`,
      format: "json",
      countrycodes: "hk",
      limit: "1",
    });
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "Accept-Language": "zh-HK,zh;q=0.9,en;q=0.8",
        "User-Agent": "DayDayPetHK/1.0 (https://daydaypet.hk)",
      },
    });
    if (res.ok) {
      const rows = (await res.json()) as Array<{ lat?: string; lon?: string; display_name?: string }>;
      const first = Array.isArray(rows) ? rows[0] : null;
      const lat = Number(first?.lat);
      const lng = Number(first?.lon);
      if (isInsideHongKong(lat, lng)) {
        return { lat, lng, label: first?.display_name || cleanLocation || cleanDistrict };
      }
    }
  } catch {}

  // 4) Area / 18-district approximate fallback so vague HK locations still plot on the map
  const combined = `${cleanLocation} ${cleanDistrict}`;
  for (const area of HK_AREA_FALLBACK_COORDS) {
    if (area.re.test(combined)) {
      const jitterLat = (Math.random() - 0.5) * 0.0022;
      const jitterLng = (Math.random() - 0.5) * 0.0022;
      return {
        lat: Number((area.lat + jitterLat).toFixed(6)),
        lng: Number((area.lng + jitterLng).toFixed(6)),
        label: area.label,
        approximate: true,
      };
    }
  }

  return null;
}

/**
 * Downloads an expiring remote image (e.g. Facebook CDN URL) and stores a permanent copy in Supabase Storage.
 */
export async function persistRemoteImageToSupabase(
  rawImageUrl: string | null | undefined,
  folder = "fb-import",
): Promise<string> {
  const imageUrl = String(rawImageUrl ?? "").trim();
  if (!/^https?:\/\//i.test(imageUrl)) return "";

  const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  if (supabaseUrl && imageUrl.startsWith(supabaseUrl)) {
    return imageUrl;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  let imageOrigin = "";
  try {
    imageOrigin = new URL(imageUrl).origin;
  } catch {}

  try {
    const res = await fetch(imageUrl, {
      cache: "no-store",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
        accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
        "accept-language": "zh-HK,zh;q=0.9,en-US;q=0.8,en;q=0.7",
        ...(imageOrigin ? { referer: `${imageOrigin}/` } : {}),
        "sec-fetch-dest": "image",
        "sec-fetch-mode": "no-cors",
        "sec-fetch-site": "same-origin",
      },
    });
    if (!res.ok) return imageUrl;

    const rawContentType = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    let mimeType = ALLOWED_IMAGE_TYPES.has(rawContentType) ? rawContentType : "image/jpeg";
    const rawBuffer = Buffer.from(await res.arrayBuffer());
    if (!rawBuffer.length || rawBuffer.length > 25 * 1024 * 1024) return imageUrl;

    let uploadBuffer: Buffer = rawBuffer;
    try {
      const sharpMod = await import("sharp");
      const sharpFn = sharpMod.default;
      const meta = await sharpFn(rawBuffer).metadata();
      if (
        meta.width &&
        meta.height &&
        (rawBuffer.length > 2 * 1024 * 1024 ||
          meta.width > 2048 ||
          meta.height > 2048 ||
          !ALLOWED_IMAGE_TYPES.has(rawContentType))
      ) {
        uploadBuffer = await sharpFn(rawBuffer)
          .rotate()
          .resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true })
          .jpeg({ quality: 85, mozjpeg: true })
          .toBuffer();
        mimeType = "image/jpeg";
      }
    } catch {
      if (uploadBuffer.length > MAX_IMAGE_BYTES) return imageUrl;
    }

    if (uploadBuffer.length > MAX_IMAGE_BYTES) return imageUrl;

    const ext = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
    const filePath = `${folder}/${Date.now()}-${randomUUID()}.${ext}`;
    const admin = supabaseAdmin();
    const { error: uploadError } = await admin.storage.from(PET_IMAGES_BUCKET).upload(filePath, uploadBuffer, {
      cacheControl: "31536000",
      upsert: false,
      contentType: mimeType,
    });
    if (uploadError) return imageUrl;

    const { data } = admin.storage.from(PET_IMAGES_BUCKET).getPublicUrl(filePath);
    return data.publicUrl || imageUrl;
  } catch {
    return imageUrl;
  } finally {
    clearTimeout(timeout);
  }
}
