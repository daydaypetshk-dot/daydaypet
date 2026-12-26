import { supabaseAdmin } from "@/lib/supabase/admin";

export const PASSPORT_REGISTRY_KEY = "pet_passport_registry_v1";
export const FOUNDING_MEMBER_LIMIT = 300;

export type PassportRegistryData = {
  nextNumber: number;
  byPassportId: Record<string, number>;
};

export type PassportFoundingStats = {
  totalRegistered: number;
  foundingIssued: number;
  foundingLimit: number;
  foundingRemaining: number;
};

export function formatPassportNumber(num: number | null | undefined): string {
  const safe = typeof num === "number" && Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
  if (!safe) return "No. ------";
  return `No. ${String(safe).padStart(6, "0")}`;
}

export function isFoundingMemberNumber(num: number | null | undefined): boolean {
  return typeof num === "number" && Number.isFinite(num) && num >= 1 && num <= FOUNDING_MEMBER_LIMIT;
}

async function readRegistry(): Promise<PassportRegistryData> {
  const admin = supabaseAdmin();
  const { data } = await admin
    .from("system_settings")
    .select("value")
    .eq("key", PASSPORT_REGISTRY_KEY)
    .maybeSingle();

  const raw = data?.value;
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
  }

  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    const obj = parsed as Partial<PassportRegistryData>;
    const byPassportId =
      obj.byPassportId && typeof obj.byPassportId === "object" ? { ...obj.byPassportId } : {};
    const maxAssigned = Object.values(byPassportId).reduce(
      (max, v) => (typeof v === "number" && v > max ? v : max),
      0,
    );
    const nextNumber =
      typeof obj.nextNumber === "number" && obj.nextNumber > maxAssigned
        ? Math.floor(obj.nextNumber)
        : maxAssigned + 1;
    return { nextNumber, byPassportId };
  }

  return { nextNumber: 1, byPassportId: {} };
}

async function writeRegistry(reg: PassportRegistryData): Promise<void> {
  const admin = supabaseAdmin();
  const { error } = await admin.from("system_settings").upsert(
    {
      key: PASSPORT_REGISTRY_KEY,
      value: JSON.stringify(reg),
      description: "毛孩護照獨立順序編號及創站會員（首 300 本）派發紀錄",
    },
    { onConflict: "key" },
  );
  if (error) {
    throw new Error(error.message);
  }
}

/**
 * Ensures every existing passport in `pet_passports` (ordered by created_at ASC)
 * has a permanent sequential passport number starting from 1.
 */
export async function syncAndGetPassportRegistry(): Promise<PassportRegistryData> {
  const admin = supabaseAdmin();
  const [reg, passportsRes] = await Promise.all([
    readRegistry(),
    admin
      .from("pet_passports")
      .select("id, created_at")
      .order("created_at", { ascending: true })
      .limit(5000),
  ]);

  const rows = passportsRes.data ?? [];
  let changed = false;
  for (const row of rows) {
    if (!reg.byPassportId[row.id]) {
      reg.byPassportId[row.id] = reg.nextNumber;
      reg.nextNumber += 1;
      changed = true;
    }
  }

  if (changed) {
    await writeRegistry(reg);
  }

  return reg;
}

export async function assignNumberForPassport(passportId: string): Promise<number> {
  const reg = await syncAndGetPassportRegistry();
  if (reg.byPassportId[passportId]) {
    return reg.byPassportId[passportId];
  }
  const num = reg.nextNumber;
  reg.byPassportId[passportId] = num;
  reg.nextNumber += 1;
  await writeRegistry(reg);
  return num;
}

export async function getPassportFoundingStats(): Promise<PassportFoundingStats> {
  const reg = await syncAndGetPassportRegistry();
  const assignedNumbers = Object.values(reg.byPassportId).filter(
    (n): n is number => typeof n === "number" && Number.isFinite(n) && n > 0,
  );
  const foundingIssued = Math.min(
    FOUNDING_MEMBER_LIMIT,
    assignedNumbers.filter((n) => n <= FOUNDING_MEMBER_LIMIT).length,
  );
  const totalRegistered = assignedNumbers.length;
  return {
    totalRegistered,
    foundingIssued,
    foundingLimit: FOUNDING_MEMBER_LIMIT,
    foundingRemaining: Math.max(0, FOUNDING_MEMBER_LIMIT - foundingIssued),
  };
}
