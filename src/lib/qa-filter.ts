import { getSignedInUserServer, getUserRoleServer } from "@/lib/auth/role";

const QA_PATTERN =
  /【?\s*qa\s*測試|qa測試|qa\s*商戶|qa\s*試食|qa\s*優惠|qa\s*個案|請勿上架|假地點|ddp-8bc09a67|clm-3af99781|測試貓|測試狗|測試商戶|測試試食|測試領養|測試二手/i;

export function isQaTestRecord(...fields: unknown[]): boolean {
  const joined = fields
    .map((f) => (typeof f === "string" ? f : f == null ? "" : String(f)))
    .join(" ");
  if (!joined.trim()) return false;
  return QA_PATTERN.test(joined);
}

/**
 * Returns true if the caller is allowed to see QA test records in public listings
 * (either explicitly passed ?showQA=1 or signed in as an admin).
 * Regular public visitors will not see QA test data, while QA rows remain intact in DB.
 */
export async function canViewQaRecordsServer(req?: Request): Promise<boolean> {
  if (req) {
    try {
      const url = new URL(req.url);
      if (url.searchParams.get("showQA") === "1") return true;
    } catch {}
  }
  try {
    const user = await getSignedInUserServer();
    if (!user) return false;
    const role = await getUserRoleServer(user.id, user.email);
    return role === "admin";
  } catch {
    return false;
  }
}
