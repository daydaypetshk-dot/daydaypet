import { withTimeout } from "@/lib/server/promise-timeout";

export type WhatsAppBridgeState =
  | "disabled"
  | "initializing"
  | "qr_ready"
  | "authenticated"
  | "ready"
  | "auth_failure"
  | "disconnected"
  | "cloud_deployed"
  | "error";

export type WhatsAppStatus = {
  enabled: boolean;
  state: WhatsAppBridgeState;
  qrDataUrl: string | null;
  accountLabel: string | null;
  lastError: string | null;
  notice: string | null;
  updatedAt: string | null;
};

type WhatsAppSendResult = { ok: true } | { ok: false; reason: string };

const SERVICE_URL = (() => {
  const raw = String(process.env.WHATSAPP_SERVICE_URL || "http://127.0.0.1:3001").trim();
  const normalized = raw.replace(/^http:\/\/localhost(?=[:/]|$)/i, "http://127.0.0.1");
  return normalized.replace(/\/+$/, "");
})();
const enabled = process.env.WHATSAPP_WEB_ENABLED === "true";

function createStatus(next: Partial<WhatsAppStatus> = {}): WhatsAppStatus {
  const base: WhatsAppStatus = {
    enabled,
    state: enabled ? "initializing" : "disabled",
    qrDataUrl: null,
    accountLabel: null,
    lastError: null,
    notice: null,
    updatedAt: null,
  };
  return { ...base, ...next, enabled };
}

function normalizeHongKongNumber(raw: string) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("852")) return digits;
  if (digits.length === 8) return `852${digits}`;
  return digits;
}

async function postJson<T>(url: string, body: unknown, timeoutMs = 12_000): Promise<T> {
  return withTimeout(
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then(async (res) => {
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg =
          typeof (json as any)?.error === "string"
            ? (json as any).error
            : `HTTP_${res.status}`;
        throw new Error(msg);
      }
      return json as T;
    }),
    timeoutMs,
    `[whatsapp-service] request timeout: ${url}`,
  );
}

async function getJson<T>(url: string, timeoutMs = 8_000): Promise<T> {
  return withTimeout(
    fetch(url, { method: "GET" }).then(async (res) => {
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg =
          typeof (json as any)?.error === "string"
            ? (json as any).error
            : `HTTP_${res.status}`;
        throw new Error(msg);
      }
      return json as T;
    }),
    timeoutMs,
    `[whatsapp-service] request timeout: ${url}`,
  );
}

function getTelegramAdminConfig() {
  const token = String(process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const chatId = String(process.env.TELEGRAM_ADMIN_CHAT_ID || "").trim();
  return { token, chatId };
}

async function sendViaTelegram(token: string, chatId: string, text: string): Promise<WhatsAppSendResult> {
  const url = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`;
  try {
    const res = await withTimeout(
      fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          disable_web_page_preview: true,
        }),
        cache: "no-store",
      }),
      15_000,
      "[telegram] request timeout",
    );
    const json = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
    if (!res.ok || !json?.ok) {
      return { ok: false, reason: `TELEGRAM_HTTP_${res.status}: ${json?.description || "send_failed"}` };
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : String(error || "telegram_failed"),
    };
  }
}

function getCallMeBotConfig() {
  const apiKey = String(process.env.CALLMEBOT_API_KEY || "").trim();
  const phone = normalizeHongKongNumber(
    String(process.env.CALLMEBOT_PHONE || process.env.ADMIN_WHATSAPP_NUMBER || "").trim(),
  );
  return { apiKey, phone };
}

async function sendViaCallMeBot(phone: string, text: string, apiKey: string): Promise<WhatsAppSendResult> {
  const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(phone)}&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(apiKey)}`;
  try {
    const res = await withTimeout(
      fetch(url, { method: "GET", cache: "no-store" }),
      15_000,
      "[callmebot] request timeout",
    );
    const bodyText = await res.text().catch(() => "");
    if (!res.ok) {
      return { ok: false, reason: `CALLMEBOT_HTTP_${res.status}: ${bodyText.slice(0, 120)}` };
    }
    if (/invalid|error|not allowed|apikey/i.test(bodyText) && !/message queued/i.test(bodyText)) {
      return { ok: false, reason: `CALLMEBOT_REJECTED: ${bodyText.slice(0, 120)}` };
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : String(error || "callmebot_failed"),
    };
  }
}

export async function getWhatsAppStatus(): Promise<WhatsAppStatus> {
  const tg = getTelegramAdminConfig();
  if (tg.token && tg.chatId) {
    return createStatus({
      enabled: true,
      state: "ready",
      accountLabel: `Telegram Bot 雲端通知（Chat ${tg.chatId}）`,
      notice: "已啟用 Telegram Bot 24 小時免費雲端通知（有新 SOS 案件、商戶入駐／認領或報料即時通知管理員）。",
      updatedAt: new Date().toISOString(),
    });
  }
  const cmb = getCallMeBotConfig();
  if (cmb.apiKey && cmb.phone) {
    return createStatus({
      enabled: true,
      state: "ready",
      accountLabel: `CallMeBot 雲端通知（+${cmb.phone}）`,
      notice: "已啟用 CallMeBot 24 小時雲端 WhatsApp 通知（免開電腦，有新案件／報料即時通知管理員）。",
      updatedAt: new Date().toISOString(),
    });
  }
  if (!enabled) return createStatus({ state: "disabled" });
  try {
    const remote = await getJson<Partial<WhatsAppStatus>>(`${SERVICE_URL}/api/status`);
    return createStatus({
      state: (remote.state as WhatsAppBridgeState) || "initializing",
      qrDataUrl: typeof remote.qrDataUrl === "string" ? remote.qrDataUrl : null,
      accountLabel: typeof remote.accountLabel === "string" ? remote.accountLabel : null,
      lastError: typeof remote.lastError === "string" ? remote.lastError : null,
      notice: typeof remote.notice === "string" ? remote.notice : null,
      updatedAt: typeof remote.updatedAt === "string" ? remote.updatedAt : null,
    });
  } catch (error) {
    const rawMessage = error instanceof Error ? error.message : String(error || "SERVICE_UNAVAILABLE");
    const connectionHint =
      rawMessage.includes("fetch failed") || rawMessage.includes("ECONNREFUSED") || rawMessage.includes("timeout")
        ? `WhatsApp bridge 未啟動或無法連線（${SERVICE_URL}）。建議改用 CallMeBot 雲端通知（於 Vercel 設定 CALLMEBOT_API_KEY 與 ADMIN_WHATSAPP_NUMBER）。`
        : rawMessage;
    return createStatus({
      state: "error",
      lastError: connectionHint,
      updatedAt: new Date().toISOString(),
    });
  }
}

export async function resetWhatsAppSession(reason = "manual_reset") {
  if (!enabled) return;
  await postJson(`${SERVICE_URL}/api/reset`, { reason }, 20_000).catch(() => {});
}

export async function sendWhatsAppText(phone: string, message: string): Promise<WhatsAppSendResult> {
  const number = normalizeHongKongNumber(phone);
  if (!number) return { ok: false, reason: "invalid_phone" };
  const text = String(message || "");
  if (!text.trim()) return { ok: false, reason: "empty_message" };

  // Prefer Telegram Bot cloud notification for admin alerts (100% free, works 24/7 on Vercel)
  const tg = getTelegramAdminConfig();
  const adminPhone = normalizeHongKongNumber(String(process.env.ADMIN_WHATSAPP_NUMBER || "").trim());
  if (tg.token && tg.chatId && (!adminPhone || number === adminPhone)) {
    return sendViaTelegram(tg.token, tg.chatId, text);
  }

  // Prefer CallMeBot cloud API for admin phone (works 24/7 on Vercel Serverless)
  const cmb = getCallMeBotConfig();
  if (cmb.apiKey && cmb.phone && number === cmb.phone) {
    return sendViaCallMeBot(cmb.phone, text, cmb.apiKey);
  }

  if (!enabled) return { ok: false, reason: "disabled" };
  try {
    await postJson(`${SERVICE_URL}/api/send`, { number, message: text }, 20_000);
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error || "send_failed") };
  }
}

/**
 * Sends a 24/7 cloud WhatsApp alert directly to the configured Admin phone via CallMeBot
 * (falls back to local bridge if CallMeBot is not configured).
 */
export async function sendAdminWhatsAppAlert(message: string): Promise<WhatsAppSendResult> {
  const text = String(message || "").trim();
  if (!text) return { ok: false, reason: "empty_message" };
  const tg = getTelegramAdminConfig();
  if (tg.token && tg.chatId) {
    return sendViaTelegram(tg.token, tg.chatId, text);
  }
  const cmb = getCallMeBotConfig();
  if (cmb.apiKey && cmb.phone) {
    return sendViaCallMeBot(cmb.phone, text, cmb.apiKey);
  }
  const fallbackPhone = normalizeHongKongNumber(String(process.env.ADMIN_WHATSAPP_NUMBER || "").trim());
  if (fallbackPhone && enabled) {
    return sendWhatsAppText(fallbackPhone, text);
  }
  return { ok: false, reason: "admin_alert_not_configured" };
}
