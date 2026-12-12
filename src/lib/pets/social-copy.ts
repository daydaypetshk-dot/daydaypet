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

export function buildSosSocialPostCopy(input: SocialCopyInput) {
  const origin = (input.origin || "https://daydaypet.hk").replace(/\/+$/, "");
  const caseUrl = `${origin}/sos/${encodeURIComponent(input.id)}`;
  const district = String(input.district || "香港").trim() || "香港";
  const location = String(input.locationName || district).trim();
  const isFound = input.caseType === "found";
  const headline = isFound
    ? `🆘【急尋主人｜${district}】${input.title}`
    : `🚨【緊急尋寵｜${district}】${input.title}`;

  const cleanPhone = String(input.phone || "").trim();
  const hasUsablePhone =
    !input.hidePhone &&
    Boolean(cleanPhone) &&
    !/^(n\/a|na|none|null|undefined|-|—|無|沒有)$/i.test(cleanPhone);

  const lines = [
    headline,
    "",
    `📍 地點：${location}`,
    `⏰ 時間：${formatHkTime(input.lostTime)}`,
    ...(input.breed ? [`🏷️ 品種：${input.breed}`] : []),
    `✨ 特徵／詳情：${String(input.features || "見詳情頁").replace(/\uFFFC/g, "").trim()}`,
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
