export const OTHER_ENCYCLOPEDIA_BREEDS = [
  "荷蘭垂耳兔",
  "荷蘭侏儒兔",
  "獅子兔",
  "安哥拉兔",
  "道奇兔",
  "巴西龜",
  "草龜",
  "盾臂龜",
  "赫曼陸龜",
  "印度星龜",
  "黃金鼠",
  "三線鼠",
  "小露寶",
  "一線鼠",
  "豹紋守宮",
  "鬆獅蜥",
  "睫角守宮",
  "藍舌石龍子",
  "綠鬣蜥",
  "其他 / 不確定品種",
] as const;

const BREED_ALIAS_GROUPS: Array<{ canonical: string; aliases: string[] }> = [
  { canonical: "凱克鸚鵡", aliases: ["凱克", "黑頭凱克", "金頭凱克", "caique"] },
  { canonical: "小太陽鸚鵡", aliases: ["小太陽", "綠頰錐尾", "green cheek", "conure"] },
  { canonical: "金太陽 / 錐尾鸚鵡", aliases: ["金太陽", "金太陽鸚鵡", "錐尾", "sun conure"] },
  { canonical: "雞尾鸚鵡 / 玄鳳", aliases: ["玄鳳", "雞尾", "玄鳳鸚鵡", "cockatiel"] },
  { canonical: "虎皮鸚鵡 / 阿蘇", aliases: ["虎皮", "阿蘇", "虎皮鸚鵡", "budgie"] },
  { canonical: "愛情鳥 / 情侶鸚鵡", aliases: ["愛情鳥", "情侶鸚鵡", "牡丹鸚鵡", "lovebird"] },
  { canonical: "太平洋鸚鵡", aliases: ["太平洋", "parrotlet"] },
  { canonical: "和尚鸚鵡", aliases: ["和尚", "monk parakeet", "quaker"] },
  { canonical: "塞內加爾鸚鵡", aliases: ["塞內加爾", "senegal"] },
  { canonical: "折衷鸚鵡", aliases: ["折衷", "eclectus"] },
  { canonical: "非洲灰鸚鵡", aliases: ["灰鸚", "灰機", "非灰", "african grey"] },
  { canonical: "葵花鳳頭鸚鵡", aliases: ["葵花", "巴丹", "鳳頭鸚鵡", "cockatoo"] },
  { canonical: "珍珠鳥", aliases: ["珍珠鳥", "斑胸草雀", "zebra finch"] },
  { canonical: "文鳥 / 金絲雀 / 雀仔", aliases: ["文鳥", "銀文鳥", "白文鳥", "金絲雀"] },
  { canonical: "邊境牧羊犬", aliases: ["邊牧", "border collie"] },
  { canonical: "比熊犬", aliases: ["比熊", "bichon"] },
  { canonical: "西施犬", aliases: ["西施", "shih tzu"] },
  { canonical: "約瑟爹利", aliases: ["約瑟", "約克夏", "yorkie", "yorkshire"] },
  { canonical: "臘腸狗", aliases: ["臘腸", "dachshund"] },
  { canonical: "異國短毛貓", aliases: ["異短", "加菲貓", "exotic shorthair"] },
  { canonical: "緬因貓", aliases: ["緬因", "maine coon"] },
  { canonical: "摺耳貓", aliases: ["蘇格蘭摺耳", "摺耳", "scottish fold"] },
  { canonical: "英國短毛貓", aliases: ["英短", "british shorthair"] },
  { canonical: "美國短毛貓", aliases: ["美短", "american shorthair"] },
  { canonical: "豹貓", aliases: ["孟加拉貓", "孟加拉", "bengal"] },
  { canonical: "荷蘭垂耳兔", aliases: ["垂耳兔", "holland lop"] },
  { canonical: "荷蘭侏儒兔", aliases: ["侏儒兔", "netherland dwarf"] },
];

export function matchesSosBreedFilter(
  pet: { breed?: string | null; title?: string | null; features?: string | null },
  selectedBreed: string,
): boolean {
  if (!selectedBreed || selectedBreed === "all") return true;
  const target = selectedBreed.trim().toLowerCase();
  const breedVal = String(pet.breed || "").trim().toLowerCase();
  if (breedVal === target) return true;

  // Match against breed + title + features using canonical name & aliases
  const haystack = `${breedVal} ${String(pet.title || "")} ${String(pet.features || "")}`.toLowerCase();
  if (target && !target.includes("其他") && haystack.includes(target)) return true;

  const group = BREED_ALIAS_GROUPS.find(
    (g) => g.canonical.toLowerCase() === target || g.aliases.some((a) => a.toLowerCase() === target),
  );
  if (group) {
    if (haystack.includes(group.canonical.toLowerCase())) return true;
    for (const alias of group.aliases) {
      if (haystack.includes(alias.toLowerCase())) return true;
    }
  }
  return false;
}

export function inferCanonicalBreed(pet: {
  breed?: string | null;
  title?: string | null;
  features?: string | null;
}): string {
  const raw = String(pet.breed || "").trim();
  const isGenericOrEmpty = !raw || raw.includes("其他") || raw.includes("不確定");

  // If raw breed is already specific, normalize known short aliases like "凱克" -> "凱克鸚鵡"
  if (!isGenericOrEmpty) {
    const low = raw.toLowerCase();
    for (const g of BREED_ALIAS_GROUPS) {
      if (g.aliases.some((a) => a.toLowerCase() === low)) {
        return g.canonical;
      }
    }
    return raw;
  }

  // Otherwise try to infer from title + features (e.g., "走失凱克" -> "凱克鸚鵡")
  const haystack = `${String(pet.title || "")} ${String(pet.features || "")}`.toLowerCase();
  for (const g of BREED_ALIAS_GROUPS) {
    if (haystack.includes(g.canonical.toLowerCase())) return g.canonical;
    for (const alias of g.aliases) {
      if (haystack.includes(alias.toLowerCase())) return g.canonical;
    }
  }
  return raw;
}
