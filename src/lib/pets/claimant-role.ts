export type SosClaimantRole = "owner" | "finder" | "witness";

export function isFoundOrSpottedCase(caseType?: string | null): boolean {
  const t = String(caseType || "").trim().toLowerCase();
  return (
    t === "found_rescued" ||
    t === "found" ||
    t === "rescued" ||
    t === "spotted_unrescued" ||
    t === "sighting" ||
    t === "spotted"
  );
}

export function resolveClaimantRoleFromCaseType(caseType?: string | null): SosClaimantRole {
  const t = String(caseType || "").trim().toLowerCase();
  if (t === "found_rescued" || t === "found" || t === "rescued") return "finder";
  if (t === "spotted_unrescued" || t === "sighting" || t === "spotted") return "witness";
  return "owner";
}

export function getClaimantRoleMeta(role: SosClaimantRole): {
  role: SosClaimantRole;
  label: string;
  buttonLabel: string;
  proofHint: string;
  proofPlaceholder: string;
} {
  if (role === "finder") {
    return {
      role: "finder",
      label: "拾獲人",
      buttonLabel: "我係報料人，管理呢宗個案",
      proofHint: "簡單證明（例如拾獲時間地點／現時安置情況／原帖截圖）",
      proofPlaceholder: "例：我係拾獲人／報料人，於今晚 8 時在屋苑大堂拾獲，現暫時安置於家中，附現場或原帖截圖…",
    };
  }
  if (role === "witness") {
    return {
      role: "witness",
      label: "目擊者",
      buttonLabel: "我係報料人，管理呢宗個案",
      proofHint: "簡單證明（例如目擊時間地點／當時情況／原帖截圖）",
      proofPlaceholder: "例：我係目擊者／原帖發佈人，當時見到毛孩往公園方向走，附原帖截圖或現場相片…",
    };
  }
  return {
    role: "owner",
    label: "主人",
    buttonLabel: "🙋 我係主人・認領呢宗個案",
    proofHint: "簡單證明（例如與毛孩合照／晶片或特徵／日常相片）",
    proofPlaceholder: "例：我係毛孩主人，毛孩名叫豆豉，左耳有小缺口，附平日合照或針卡…",
  };
}
