import {
  getClaimantRoleMeta,
  resolveClaimantRoleFromCaseType,
  type SosClaimantRole,
} from "@/lib/pets/claimant-role";
import { supabaseAdmin } from "@/lib/supabase/admin";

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

export async function sendAdminTelegramNotice(text: string): Promise<void> {
  const botToken = String(process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const chatId = String(process.env.TELEGRAM_CHAT_ID || "").trim();
  if (!botToken || !chatId) return;
  try {
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        disable_web_page_preview: true,
      }),
    });
  } catch {
    // Non-blocking
  }
}
