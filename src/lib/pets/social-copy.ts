export type SocialCopyInput = {
  id: string;
  title: string;
  caseType?: string | null;
  district?: string | null;
  locationName?: string | null;
  lostTime?: string | null;
  breed?: string | null;
  features?: string | null;
  phone?: string | null;
  hidePhone?: boolean;
  origin?: string;
};

function formatHkTime(raw?: string | null) {
  if (!raw) return "見詳情頁";
  try {
    const d = new Date(raw);
    if (!Number.isFinite(d.getTime())) return String(raw);
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Hong_Kong",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(d);
    const pick = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value ?? "";
    const datePart = `${pick("year")}-${pick("month")}-${pick("day")}`;
    const sec = Number(pick("second"));
    const fuzzyMap: Record<number, string> = {
      1: "朝早",
      2: "中午",
      3: "下午",
      4: "晚上",
      5: "凌晨",
      6: "時間不詳",
    };
    if (fuzzyMap[sec]) {
      return `${datePart} ${fuzzyMap[sec]}`;
    }
    return `${datePart} ${pick("hour")}:${pick("minute")}`;
  } catch {
    return String(raw);
  }
}

function normalizeFeatureLines(rawFeatures: string): {
  lines: string[];
  hasTime: boolean;
  hasBreed: boolean;
} {
  const cleaned = rawFeatures.replace(/\uFFFC/g, "").replace(/\r\n/g, "\n").trim();
  if (!cleaned) return { lines: [], hasTime: false, hasBreed: false };

  let hasTime = false;
  let hasBreed = false;
  const seen = new Set<string>();
  const result: string[] = [];

  for (const rawLine of cleaned.split("\n")) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Convert leading *, ＊, or - bullet markers to clean round bullet •
    const formatted = trimmed.replace(/^[*＊\-•·]\s*/, "• ");
    const isBullet = /^[*＊\-•·]\s*/.test(trimmed);
    const body = isBullet ? formatted.slice(2).trim() : trimmed;
    if (!body) continue;

    const dedupeKey = body.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    if (/^(走失|失蹤|發現|發生|拾獲|目擊)?時間\s*[:：]/.test(body)) {
      hasTime = true;
    }
    if (/^(品種|品種[／/]性別|貓種|狗種|雀種)\s*[:：]/.test(body)) {
      hasBreed = true;
    }

    result.push(isBullet ? `• ${body}` : body);
  }

  return { lines: result, hasTime, hasBreed };
}

export function buildSosSocialPostCopy(input: SocialCopyInput) {
  const origin = (input.origin || "https://daydaypethk.com").replace(/\/+$/, "");
  const caseUrl = `${origin}/sos/${encodeURIComponent(input.id)}`;
  const district = String(input.district || "香港").trim() || "香港";
  const rawLocation = String(input.locationName || "").trim();
  const detailedLocation =
    rawLocation && rawLocation !== "未提供位置"
      ? district !== "香港" && !rawLocation.includes(district.replace(/區$/, ""))
        ? `${district} ${rawLocation}`
        : rawLocation
      : district;

  const isFound = input.caseType === "found" || input.caseType === "found_rescued";
  const headline = isFound
    ? `🆘【急尋主人｜${district}】${input.title}`
    : `🚨【緊急尋寵｜${district}】${input.title}`;

  const cleanPhone = String(input.phone || "").trim();
  const hasUsablePhone =
    !input.hidePhone &&
    Boolean(cleanPhone) &&
    !/^(n\/a|na|none|null|undefined|-|—|無|沒有)$/i.test(cleanPhone);

  const { lines: featureLines, hasTime: hasTimeInFeatures, hasBreed: hasBreedInFeatures } =
    normalizeFeatureLines(String(input.features || ""));

  // Strip redundant location line inside features if it matches detailedLocation
  const filteredFeatureLines = featureLines.filter((line) => {
    const body = line.replace(/^•\s*/, "");
    const locMatch = body.match(/^(走失|失蹤|發現|拾獲)?地點\s*[:：]\s*(.+)$/);
    if (locMatch && detailedLocation.includes(locMatch[2].trim())) {
      return false;
    }
    return true;
  });

  const featureBlock: string[] = [];
  if (filteredFeatureLines.length === 0) {
    featureBlock.push("✨ 特徵／詳情：見詳情頁");
  } else if (filteredFeatureLines.length === 1) {
    const single = filteredFeatureLines[0].replace(/^•\s*/, "").replace(/^特徵\s*[:：]\s*/, "");
    featureBlock.push(`✨ 特徵／詳情：${single}`);
  } else {
    featureBlock.push("✨ 特徵／詳情：");
    featureBlock.push(...filteredFeatureLines);
  }

  const lines = [
    headline,
    "",
    `📍 地點：${detailedLocation}`,
    ...(!hasTimeInFeatures ? [`⏰ 時間：${formatHkTime(input.lostTime)}`] : []),
    ...(input.breed && !hasBreedInFeatures ? [`🏷️ 品種：${input.breed}`] : []),
    ...featureBlock,
    hasUsablePhone
      ? `📞 聯絡電話 / WhatsApp：${cleanPhone}`
      : "📞 聯絡方式：請點下方日日寵連結即時回報目擊位置及聯絡報料人",
    "",
    `🗺️ 即時地圖定位 & 回報目擊線索：`,
    caseUrl,
    "",
    `請各位${district}街坊幫忙留意及轉發 🙏 每個 Share 都可能幫到毛孩早日平安回家！`,
    "",
    `#日日寵 #DayDayPet #香港走失寵物 #${district.replace(/\s+/g, "")} #尋寵啟事 #香港毛孩`,
  ];

  return lines.join("\n");
}
