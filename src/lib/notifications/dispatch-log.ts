import { supabaseAdmin } from "@/lib/supabase/admin";

export type NotificationDispatchChannel =
  | "whatsapp_owner_sighting"
  | "in_app_owner_sighting"
  | "whatsapp_admin_pending_report"
  | "whatsapp_reporter_approved"
  | "email_reporter_approved"
  | "email_reporter_rejected"
  | "email_case_reunited"
  | "email_owner_sighting";
export type NotificationDispatchStatus = "sent" | "skipped_rate_limited" | "failed";

type CreateDispatchLogInput = {
  petId: string;
  ownerUserId?: string | null;
  channel: NotificationDispatchChannel;
  status: NotificationDispatchStatus;
  metadata?: Record<string, unknown>;
};

export async function createNotificationDispatchLog(input: CreateDispatchLogInput) {
  const admin = supabaseAdmin();
  const baseMetadata = input.metadata ?? {};

  const insertFull = async (
    override?: Partial<{ status: string; channel: string; metadata: Record<string, unknown> }>,
  ) => {
    return admin.from("notification_dispatch_logs").insert({
      pet_id: input.petId,
      owner_user_id: input.ownerUserId ?? null,
      channel: override?.channel ?? input.channel,
      status: override?.status ?? input.status,
      metadata: override?.metadata ?? baseMetadata,
    });
  };

  const { error } = await insertFull();
  if (!error) return;

  const message = String(error.message || "");

  if (message.includes("column") && (message.includes("status") || message.includes("owner_user_id"))) {
    const { error: retryError } = await admin.from("notification_dispatch_logs").insert({
      pet_id: input.petId,
      channel: input.channel,
      metadata: baseMetadata,
    });
    if (!retryError) return;
    throw new Error(retryError.message);
  }

  if (
    input.status === "failed" &&
    (message.includes("notification_dispatch_logs_status_check") || message.includes("status_check"))
  ) {
    const { error: retryError } = await insertFull({
      status: "sent",
      metadata: { ...baseMetadata, legacyStatus: "failed" },
    });
    if (!retryError) return;
    throw new Error(retryError.message);
  }

  throw new Error(error.message);
}
