export type GoldenHourSpecies =
  | "dog"
  | "cat"
  | "bird"
  | "rabbit"
  | "hamster"
  | "turtle"
  | "lizard"
  | "other";

export type ChecklistStep = {
  id: string;
  title: string;
  detail: string;
};

export type SpeciesGoldenHourConfig = {
  key: GoldenHourSpecies;
  icon: string;
  label: string;
  firstHour: ChecklistStep[];
  first24Hours: ChecklistStep[];
};

const COMMON_FIRST_HOUR_BASE: ChecklistStep[] = [
  {
    id: "common-h1-stay",
    title: "留一人喺走失原地留守",
    detail: "受驚寵物有機會折返走失原位尋找主人，建議安排至少一人留守原地，切勿大聲呼喝或追趕。",
  },
  {
    id: "common-h1-poster",
    title: "印製並張貼尋寵街招",
    detail: "可免費下載日日寵 A4 街招 PDF 及 IG Story 轉發圖，張貼於附近大廈管理處、保安亭、停車場及顯眼出入口。",
  },
  {
    id: "common-h1-share",
    title: "轉發至當區街坊及尋寵群組",
    detail: "盡快將日日寵 SOS 個案連結轉發至 WhatsApp 街坊群組及 Facebook 尋寵專頁，讓附近人士協助留意。",
  },
];

const COMMON_24H_END: ChecklistStep[] = [
  {
    id: "common-h24-scam",
    title: "保持冷靜，提防假尋寵騙徒",
    detail: "親眼見到寵物前，切勿因「車費／醫藥費／報酬」等理由先轉帳或匯款，務必要求即時視像或指定動作相片核實。",
  },
];

export const GOLDEN_HOUR_SPECIES_LIST: SpeciesGoldenHourConfig[] = [
  {
    key: "dog",
    icon: "🐶",
    label: "狗",
    firstHour: [
      ...COMMON_FIRST_HOUR_BASE,
      {
        id: "dog-h1-clothes",
        title: "於原地放置帶有主人氣味嘅衣物及清水",
        detail: "放置主人著過嘅上衣或狗狗常用毛巾，有助吸引走失狗狗喺附近停留等待。",
      },
      {
        id: "dog-h1-vet",
        title: "通知附近獸醫診所及 24 小時動物醫院",
        detail: "好心人拾獲狗狗後常會帶往附近診所掃描晶片，建議留低狗狗相片、晶片號碼及聯絡電話。",
      },
    ],
    first24Hours: [
      {
        id: "dog-h24-night",
        title: "把握夜晚安靜時段重返現場搜索",
        detail: "晚上人車減少後，受驚狗狗較敢走出藏匿處；可沿平日散步路線輕聲呼喚並留意暗角。",
      },
      {
        id: "dog-h24-workers",
        title: "向附近保安員、清潔工及放狗街坊派發街招",
        detail: "佢哋長時間喺區內巡邏或活動，較容易留意到走失犬隻嘅行蹤。",
      },
      ...COMMON_24H_END,
    ],
  },
  {
    key: "cat",
    icon: "🐱",
    label: "貓",
    firstHour: [
      ...COMMON_FIRST_HOUR_BASE,
      {
        id: "cat-h1-litter",
        title: "於走失位置或門外放置用過嘅貓砂及主人衣物",
        detail: "熟悉氣味有助受驚貓咪辨認方向；避免大聲叫喊，以免令貓咪更緊張匿藏。",
      },
      {
        id: "cat-h1-100m",
        title: "逐一排查附近約 100 米內暗位",
        detail: "受驚貓咪往往匿藏於近距離狹窄空間，重點檢查大廈後樓梯、車底、花槽、冷氣機槽、垃圾房及後巷。",
      },
    ],
    first24Hours: [
      {
        id: "cat-h24-night",
        title: "於深夜至凌晨安靜時段帶手電筒重返搜索",
        detail: "環境安靜時貓咪較願意回應；用手電筒平視掃射草叢、車底及暗角，留意貓眼反光，配合輕敲罐頭聲呼喚。",
      },
      {
        id: "cat-h24-vet",
        title: "通知附近獸醫診所及區內餵貓義工",
        detail: "留低貓咪相片及聯絡方式，請附近餵貓義工幫忙留意新出現嘅陌生貓隻。",
      },
      ...COMMON_24H_END,
    ],
  },
  {
    key: "bird",
    icon: "🦜",
    label: "雀",
    firstHour: [
      ...COMMON_FIRST_HOUR_BASE,
      {
        id: "bird-h1-look-up",
        title: "留意附近高處樹梢、屋簷及電線，切勿大聲追趕",
        detail: "受驚雀鳥多數先飛上附近高處觀望，切忌大聲叫喊或揮手追趕以免嚇至越飛越遠。",
      },
      {
        id: "bird-h1-sound-cage",
        title: "播放同種雀鳥叫聲，並擺放原本雀籠及熟悉食物",
        detail: "喺走失位置或窗邊放好打開門嘅原裝雀籠、熟悉零食及清水，並輕播同種叫聲吸引牠回應及飛回。",
      },
      {
        id: "bird-h1-groups",
        title: "即時通知香港雀友尋鳥群組（切勿公開完整腳環號碼）",
        detail: "轉發時請保留完整腳環號碼不公開，作為日後核實真主人或尋回核對之用。",
      },
    ],
    first24Hours: [
      {
        id: "bird-h24-dawn",
        title: "於清晨日出後及黃昏前再次沿附近公園樹林呼喚",
        detail: "雀鳥於清晨及黃昏較活躍及容易發聲回應，可帶同熟悉零食及小毛巾外出尋找。",
      },
      {
        id: "bird-h24-vet",
        title: "通知附近珍禽異獸獸醫診所及物業管理處",
        detail: "部分走失雀鳥體力下降後會停落大廈平台或公園地面，請管理處及清潔人員幫忙留意。",
      },
      ...COMMON_24H_END,
    ],
  },
  {
    key: "rabbit",
    icon: "🐰",
    label: "兔",
    firstHour: [
      ...COMMON_FIRST_HOUR_BASE,
      {
        id: "rabbit-h1-corners",
        title: "檢查附近暗角、家具底、花槽底及灌木叢",
        detail: "兔仔受驚會鑽入狹窄陰暗位置靜止不動，請蹲低身用手電筒仔細檢查每個縫隙及草叢底。",
      },
      {
        id: "rabbit-h1-food",
        title: "放置熟悉牧草、乾糧或蔬果吸引，切勿追趕",
        detail: "保持動作輕柔安靜，切忌從後方追趕以免兔仔驚慌衝出馬路。",
      },
    ],
    first24Hours: [
      {
        id: "rabbit-h24-dusk",
        title: "於黃昏及清晨時段重點搜索",
        detail: "兔仔於晨昏時段較活躍，可於附近草地及花槽旁輕放牧草守候。",
      },
      {
        id: "rabbit-h24-vet",
        title: "通知附近異寵／兔科獸醫診所及管理處",
        detail: "兔仔長時間唔進食易引致腸道不適，尋回後建議密切觀察進食及排便情況。",
      },
      ...COMMON_24H_END,
    ],
  },
  {
    key: "hamster",
    icon: "🐹",
    label: "倉鼠",
    firstHour: [
      ...COMMON_FIRST_HOUR_BASE,
      {
        id: "hamster-h1-corners",
        title: "先封好房門縫隙，逐一檢查室內暗角及家具底",
        detail: "細心檢查櫃底、雪櫃背、梳化底、鞋櫃及雜物箱；切勿用力拉動重型傢俬以免壓傷倉鼠。",
      },
      {
        id: "hamster-h1-food",
        title: "於牆邊放熟悉糧食及浴沙，切勿大聲追趕",
        detail: "倉鼠習慣貼牆行走，可於各房間牆角放少量葵花籽或倉鼠糧，觀察邊一處有進食痕跡以縮小範圍。",
      },
    ],
    first24Hours: [
      {
        id: "hamster-h24-night",
        title: "晚上關燈保持安靜，留意細微抓撓及走動聲",
        detail: "倉鼠屬夜行性動物，夜晚較活躍；可放置鋪有厚紙巾嘅安全深桶配合斜板及食物引導。",
      },
      ...COMMON_24H_END,
    ],
  },
  {
    key: "turtle",
    icon: "🐢",
    label: "龜",
    firstHour: [
      ...COMMON_FIRST_HOUR_BASE,
      {
        id: "turtle-h1-water-grass",
        title: "仔細檢查附近水邊、草叢、花槽及陰暗石縫",
        detail: "水龜傾向尋找潮濕或有水位置，陸龜常沿牆邊或鑽入草叢、落葉堆及家具底躲藏。",
      },
      {
        id: "turtle-h1-sun",
        title: "留意有陽光照射嘅曬太陽位置",
        detail: "龜類需靠陽光或熱源提升體溫，日間可重點檢查有日照嘅平地、露台角落及草坪邊緣。",
      },
    ],
    first24Hours: [
      {
        id: "turtle-h24-warm",
        title: "於上午至中午氣溫回暖時段再次搜索",
        detail: "氣溫較暖時龜類活動意欲較高，可沿走失點周邊 50–100 米草叢及水溝再巡查。",
      },
      {
        id: "turtle-h24-vet",
        title: "通知附近異寵診所及屋苑管理處",
        detail: "請清潔及園藝人員修剪草叢前幫忙留意。",
      },
      ...COMMON_24H_END,
    ],
  },
  {
    key: "lizard",
    icon: "🦎",
    label: "蜥蜴",
    firstHour: [
      ...COMMON_FIRST_HOUR_BASE,
      {
        id: "lizard-h1-warm-sun",
        title: "檢查陽光曬到嘅溫暖位置、電器附近及草叢",
        detail: "蜥蜴屬變溫動物，常會躲喺暖氣／電器散熱口附近、窗簾後方、高處樹枝或日照石面。",
      },
      {
        id: "lizard-h1-corners",
        title: "檢查暗角、隙縫及水邊草叢，切勿強捉尾巴",
        detail: "發現後保持冷靜輕手包覆，切忌捉住尾巴拉扯以免引致斷尾或受傷。",
      },
    ],
    first24Hours: [
      {
        id: "lizard-h24-heat",
        title: "於室內可擺放安全加溫燈／熱石點吸引出現",
        detail: "如於室內走失，關好門窗後可設單一溫暖光源點及淺水碟，留意守宮（夜間）或日行蜥蜴（日間）活動時段。",
      },
      {
        id: "lizard-h24-vet",
        title: "通知附近異寵診所及管理處",
        detail: "避免誤被當作野生爬蟲驅趕，請先向鄰居及管理處提供相片說明無害。",
      },
      ...COMMON_24H_END,
    ],
  },
  {
    key: "other",
    icon: "🐾",
    label: "其他",
    firstHour: [
      ...COMMON_FIRST_HOUR_BASE,
      {
        id: "other-h1-familiar",
        title: "原地放置熟悉氣味墊料、食物及清水",
        detail: "保持現場安靜，避免多人圍觀或追趕令寵物受驚逃向更遠位置。",
      },
      {
        id: "other-h1-corners",
        title: "逐一排查周邊暗角、草叢及隱蔽縫隙",
        detail: "因應寵物習性（地棲／樹棲／水棲）檢查對應高度及陰涼角落。",
      },
    ],
    first24Hours: [
      {
        id: "other-h24-vet",
        title: "通知附近珍禽異獸診所及屋苑管理處",
        detail: "留低相片、外觀特徵及聯絡電話，方便有人拾獲時第一時間聯絡你。",
      },
      ...COMMON_24H_END,
    ],
  },
];

export type GoldenHourReportStatus = "unreported" | "reported";

export function getGoldenHourConfig(species: GoldenHourSpecies): SpeciesGoldenHourConfig {
  return (
    GOLDEN_HOUR_SPECIES_LIST.find((s) => s.key === species) ?? GOLDEN_HOUR_SPECIES_LIST[0]
  );
}

export function getGoldenHourStepText(
  step: ChecklistStep,
  reportStatus: GoldenHourReportStatus,
): { title: string; detail: string } {
  if (reportStatus === "unreported") {
    if (step.id === "common-h1-poster") {
      return {
        title: "先填報料表生成並張貼尋寵街招",
        detail:
          "未報案用戶請先於日日寵 SOS 免費填寫報料表，系統會自動生成 A4 街招 PDF 及 IG Story 轉發圖，方便張貼於大廈管理處、保安亭、停車場及顯眼出入口。",
      };
    }
    if (step.id === "common-h1-share") {
      return {
        title: "先填報料表生成個案連結，再轉發至群組",
        detail:
          "未有尋寵連結前，建議先喺日日寵 SOS 填寫報料表生成專屬個案連結，取得連結後再轉發至 WhatsApp 街坊群組及 Facebook 尋寵專頁。",
      };
    }
    return { title: step.title, detail: step.detail };
  }

  if (step.id === "common-h1-poster") {
    return {
      title: "下載個案 A4 街招並張貼於附近顯眼處",
      detail:
        "直接喺你嘅 SOS 個案頁下載免費 A4 街招 PDF 及 IG Story 轉發圖，張貼於附近大廈管理處、保安亭、停車場及顯眼出入口。",
    };
  }
  if (step.id === "common-h1-share") {
    return {
      title: "即時轉發 SOS 個案連結至街坊及尋寵群組",
      detail:
        "盡快將你已生成嘅日日寵 SOS 專屬個案連結轉發至 WhatsApp 街坊群組及 Facebook 尋寵專頁，讓附近人士協助留意。",
    };
  }
  return { title: step.title, detail: step.detail };
}
