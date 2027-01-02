import {
  getClaimantRoleMeta,
  resolveClaimantRoleFromCaseType,
  type SosClaimantRole,
} from "@/lib/pets/claimant-role";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sendAdminWhatsAppAlert } from "@/lib/whatsapp/client";

export { getClaimantRoleMeta, resolveClaimantRoleFromCaseType, type SosClaimantRole };

export const SOS_OWNER_CLAIMS_KEY = "sos_owner_claims_v1";

export type SosOwnerClaimStatus = "pending" | "approved" | "rejected" | "unbound";

export type SosOwnerClaimRecord = {
  id: string;
  pet_id: string;
  user_id: string;
  claimant_role?: SosClaimantRole;
  applicant_email: string;
  applicant_name: string;
  contact_phone: string;
  proof_note: string;
  proof_image_url: string | null;
  status: SosOwnerClaimStatus;
  admin_note: string | null;
  appeal_count: number;
  appeal_history: Array<{
    submitted_at: string;
    note: string;
    proof_image_url?: string | null;
    previous_rejection?: string | null;
  }>;
  created_at: string;
  updated_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  unbound_at?: string | null;
  unbound_by?: string | null;
  unbound_reason?: string | null;
  unbind_history?: Array<{
    unbound_at: string;
    unbound_by: string;
    reason: string;
  }>;
};

export async function loadSosOwnerClaims(): Promise<SosOwnerClaimRecord[]> {
  const admin = supabaseAdmin();
  const { data } = await admin
    .from("system_settings")
    .select("value")
    .eq("key", SOS_OWNER_CLAIMS_KEY)
    .maybeSingle();

  const raw = data?.value;
  if (Array.isArray(raw)) {
    return raw as SosOwnerClaimRecord[];
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as SosOwnerClaimRecord[];
    } catch {
      return [];
    }
  }
  return [];
}

export async function saveSosOwnerClaims(claims: SosOwnerClaimRecord[]): Promise<void> {
  const admin = supabaseAdmin();
  const { error } = await admin.from("system_settings").upsert(
    {
      key: SOS_OWNER_CLAIMS_KEY,
      value: JSON.stringify(claims),
      description: "自動收錄 SOS 個案主人認領申請紀錄",
    },
    { onConflict: "key" },
  );
  if (error) {
    throw new Error(error.message);
  }
}

export async function sendAdminTelegramNotice(text: string): Promise<{ ok: boolean; reason?: string }> {
  try {
    const res = await sendAdminWhatsAppAlert(text);
    return res.ok ? { ok: true } : { ok: false, reason: res.reason };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : "telegram_error" };
  }
}
