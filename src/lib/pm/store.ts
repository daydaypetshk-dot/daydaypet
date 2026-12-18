import { supabaseAdmin } from "@/lib/supabase/admin";

export type PmSourceType = "secondhand" | "adoption" | "merchant_product" | "sos";

export type PmConversation = {
  id: string;
  source_type: PmSourceType;
  source_id: string;
  source_title: string;
  source_url: string;
  owner_user_id: string;
  owner_label: string;
  initiator_user_id: string;
  initiator_label: string;
  last_message_at: string;
  last_message_preview: string;
  owner_unread_count: number;
  initiator_unread_count: number;
  last_email_notified_owner_at?: string | null;
  last_email_notified_initiator_at?: string | null;
  created_at: string;
};

export type PmMessage = {
  id: string;
  conversation_id: string;
  sender_user_id: string;
  sender_label: string;
  body: string;
  has_link: boolean;
  created_at: string;
};

export type PmBlock = {
  blocker_user_id: string;
  blocked_user_id: string;
  created_at: string;
};

export type PmReport = {
  id: string;
  conversation_id: string;
  message_id?: string | null;
  reporter_user_id: string;
  reporter_email?: string | null;
  reported_user_id: string;
  reason: string;
  status: "open" | "resolved" | "dismissed";
  admin_note?: string | null;
  handled_by?: string | null;
  handled_by_email?: string | null;
  handled_at?: string | null;
  created_at: string;
};

const KEYS = {
  conversations: "pm_conversations_v1",
  messages: "pm_messages_v1",
  blocks: "pm_blocks_v1",
  reports: "pm_reports_v1",
} as const;

async function readList<T>(key: string): Promise<T[]> {
  const admin = supabaseAdmin();
  const { data } = await admin
    .from("system_settings")
    .select("value")
    .eq("key", key)
    .maybeSingle();
  const val = data?.value;
  if (Array.isArray(val)) return val as T[];
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

async function writeList<T>(key: string, list: T[]) {
  const admin = supabaseAdmin();
  const { error } = await admin
    .from("system_settings")
    .upsert({ key, value: list }, { onConflict: "key" });
  return error;
}

export const loadPmConversations = () => readList<PmConversation>(KEYS.conversations);
export const savePmConversations = (list: PmConversation[]) => writeList(KEYS.conversations, list);
export const loadPmMessages = () => readList<PmMessage>(KEYS.messages);
export const savePmMessages = (list: PmMessage[]) => writeList(KEYS.messages, list);
export const loadPmBlocks = () => readList<PmBlock>(KEYS.blocks);
export const savePmBlocks = (list: PmBlock[]) => writeList(KEYS.blocks, list);
export const loadPmReports = () => readList<PmReport>(KEYS.reports);
export const savePmReports = (list: PmReport[]) => writeList(KEYS.reports, list);

export function containsUrl(text: string): boolean {
  return /(?:https?:\/\/|www\.|wa\.me\/|t\.me\/|bit\.ly\/|tinyurl\.com\/|[a-z0-9-]+\.(?:com|hk|net|org|io|co|me|cc|xyz)\b)/i.test(
    String(text || ""),
  );
}

export function isBlockedBetween(blocks: PmBlock[], userA: string, userB: string): boolean {
  return blocks.some(
    (b) =>
      (b.blocker_user_id === userA && b.blocked_user_id === userB) ||
      (b.blocker_user_id === userB && b.blocked_user_id === userA),
  );
}

export async function resolveSourceLiveStatus(
  sourceType: PmSourceType,
  sourceId: string,
): Promise<{ status: "active" | "sold" | "adopted" | "reunited" | "removed"; label: string | null }> {
  const admin = supabaseAdmin();
  try {
    if (sourceType === "secondhand") {
      const { data } = await admin.from("secondhand_items").select("status").eq("id", sourceId).maybeSingle();
      if (!data) return { status: "removed", label: "⚠️ 此二手物品已刪除或下架" };
      if (data.status === "sold") return { status: "sold", label: "📦 此二手物品已售出／已贈出" };
      if (data.status === "rejected") return { status: "removed", label: "⚠️ 此二手物品已下架" };
      return { status: "active", label: null };
    }
    if (sourceType === "adoption") {
      const { data } = await admin.from("pet_adoptions").select("status").eq("id", sourceId).maybeSingle();
      if (!data) return { status: "removed", label: "⚠️ 此領養帖已刪除或下架" };
      if (data.status === "adopted") return { status: "adopted", label: "🏡 此毛孩已搵到新家" };
      if (data.status === "rejected") return { status: "removed", label: "⚠️ 此領養帖已下架" };
      return { status: "active", label: null };
    }
    if (sourceType === "sos") {
      const { data } = await admin.from("pets").select("status").eq("id", sourceId).maybeSingle();
      if (!data) return { status: "removed", label: "⚠️ 此尋寵個案已移除" };
      if (data.status === "resolved") return { status: "reunited", label: "🎉 此毛孩已平安尋回／結案" };
      return { status: "active", label: null };
    }
    if (sourceType === "merchant_product") {
      const { data } = await admin.from("merchant_products").select("is_active").eq("id", sourceId).maybeSingle();
      if (!data || data.is_active === false) return { status: "removed", label: "⚠️ 此商戶產品已下架" };
      return { status: "active", label: null };
    }
  } catch {}
  return { status: "active", label: null };
}
