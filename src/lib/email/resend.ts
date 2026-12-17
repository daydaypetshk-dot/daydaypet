import { Resend } from "resend";

import { supabaseAdmin } from "@/lib/supabase/admin";

export function getCanonicalSiteUrl(fallbackOrigin?: string): string {
  const configured =
    String(process.env.NEXT_PUBLIC_SITE_URL || "").trim() ||
    String(process.env.NEXT_PUBLIC_APP_URL || "").trim();
  if (configured) return configured.replace(/\/+$/, "");
  if (fallbackOrigin && /^https?:\/\//i.test(fallbackOrigin)) {
    return fallbackOrigin.replace(/\/+$/, "");
  }
  return "https://daydaypethk.com";
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildBrandedHtml(params: {
  heading: string;
  bodyLines: string[];
  ctaLabel?: string;
  ctaUrl?: string;
}): string {
  const paragraphs = params.bodyLines
    .filter(Boolean)
    .map((line) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.65;color:#334155;">${escapeHtml(line)}</p>`)
    .join("");

  const ctaBlock =
    params.ctaLabel && params.ctaUrl
      ? `<div style="margin:24px 0 8px;">
           <a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:12px;">
             ${escapeHtml(params.ctaLabel)}
           </a>
         </div>`
      : "";

  return `<!doctype html>
<html lang="zh-HK">
<body style="margin:0;padding:24px 12px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans TC',sans-serif;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:20px;border:1px solid #e2e8f0;overflow:hidden;">
    <div style="background:linear-gradient(135deg,#ecfdf5,#fffbeb);padding:20px 24px;border-bottom:1px solid #e2e8f0;">
      <div style="font-size:13px;font-weight:800;color:#047857;">🐾 日日寵 DayDayPet</div>
      <h1 style="margin:6px 0 0;font-size:20px;font-weight:900;color:#0f172a;">${escapeHtml(params.heading)}</h1>
    </div>
    <div style="padding:24px;">
      ${paragraphs}
      ${ctaBlock}
    </div>
    <div style="padding:16px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;line-height:1.6;">
      日日寵 DayDayPet（hkmamishop）｜屯門澤豐花園商場地庫 LG30 號舖<br/>
      如需協助歡迎 WhatsApp：<a href="https://wa.me/85293597785" style="color:#047857;font-weight:700;">9359 7785</a>
    </div>
  </div>
</body>
</html>`;
}

export async function sendDayDayPetEmail(params: {
  to: string;
  subject: string;
  heading: string;
  bodyLines: string[];
  ctaLabel?: string;
  ctaUrl?: string;
  from?: string;
  replyTo?: string;
}): Promise<{ ok: boolean; id?: string; reason?: string }> {
  const to = String(params.to || "").trim().toLowerCase();
  if (!to || !to.includes("@")) {
    return { ok: false, reason: "invalid_recipient" };
  }

  const apiKey = String(process.env.RESEND_API_KEY || "").trim();
  if (!apiKey) {
    return { ok: false, reason: "resend_api_key_not_configured" };
  }

  const from =
    String(params.from || "").trim() ||
    String(process.env.RESEND_FROM_EMAIL || "").trim() ||
    "日日寵 DayDayPet <info@daydaypethk.com>";

  const replyTo = String(params.replyTo || "").trim() || "info@daydaypethk.com";

  try {
    const resend = new Resend(apiKey);
    const plainText = [
      `日日寵 DayDayPet — ${params.heading}`,
      "",
      ...params.bodyLines.filter(Boolean),
      ...(params.ctaLabel && params.ctaUrl ? ["", `${params.ctaLabel}: ${params.ctaUrl}`] : []),
      "",
      "日日寵 DayDayPet（hkmamishop）｜屯門澤豐花園商場地庫 LG30 號舖",
      "聯絡電郵：info@daydaypethk.com｜WhatsApp：9359 7785",
    ].join("\n");

    const { data, error } = await resend.emails.send({
      from,
      to: [to],
      replyTo,
      subject: params.subject,
      text: plainText,
      html: buildBrandedHtml({
        heading: params.heading,
        bodyLines: params.bodyLines,
        ctaLabel: params.ctaLabel,
        ctaUrl: params.ctaUrl,
      }),
    });
    if (error) {
      return { ok: false, reason: error.message || "resend_send_failed" };
    }
    return { ok: true, id: data?.id };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function resolveUserEmailById(userId: string | null | undefined): Promise<string | null> {
  const uid = String(userId || "").trim();
  if (!uid) return null;
  try {
    const admin = supabaseAdmin();
    const { data, error } = await admin.auth.admin.getUserById(uid);
    if (error || !data?.user?.email) return null;
    return data.user.email.trim().toLowerCase();
  } catch {
    return null;
  }
}
