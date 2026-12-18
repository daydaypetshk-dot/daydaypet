import { supabaseAdmin } from "@/lib/supabase/admin";

export const MERCHANT_TRANSFERS_SETTING_KEY = "merchant_transfer_requests_v1";

export type MerchantTransferStatus =
  | "pending_admin"
  | "pending_owner_confirm"
  | "completed"
  | "rejected"
  | "expired";

export type MerchantTransferRecord = {
  id: string;
  place_id: string;
  place_name: string;
  from_user_id: string | null;
  from_email: string;
  to_name: string;
  to_phone: string;
  to_email: string;
  proof_note: string;
  proof_path?: string | null;
  status: MerchantTransferStatus;
  confirm_token?: string | null;
  confirm_expires_at?: string | null;
  approved_by?: string | null;
  approved_by_email?: string | null;
  approved_at?: string | null;
  completed_at?: string | null;
  admin_note?: string | null;
  created_at: string;
};

export async function loadMerchantTransfers(): Promise<MerchantTransferRecord[]> {
  const admin = supabaseAdmin();
  const { data } = await admin
    .from("system_settings")
    .select("value")
    .eq("key", MERCHANT_TRANSFERS_SETTING_KEY)
    .maybeSingle();
  const val = data?.value;
  if (Array.isArray(val)) return val as MerchantTransferRecord[];
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? (parsed as MerchantTransferRecord[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export async function saveMerchantTransfers(list: MerchantTransferRecord[]) {
  const admin = supabaseAdmin();
  const { error } = await admin
    .from("system_settings")
    .upsert(
      { key: MERCHANT_TRANSFERS_SETTING_KEY, value: list },
      { onConflict: "key" },
    );
  return error;
}
