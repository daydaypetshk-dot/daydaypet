export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import {
  handleAdoptionWebhookMarkAdopted,
  handleAdoptionWebhookSubmit,
  handleAdoptionWebhookUpdatePhoto,
} from "@/lib/adoptions/webhook-handler";

function getSecret(req: Request) {
  const header =
    req.headers.get("x-webhook-secret") ??
    req.headers.get("x-apify-webhook-secret") ??
    req.headers.get("authorization");
  if (!header) return null;
  const m = header.match(/^Bearer\s+(.+)$/i);
  return (m?.[1] ?? header).trim();
}

export async function POST(req: Request) {
  const apifySecret = String(process.env.APIFY_WEBHOOK_SECRET || "").trim();
  const museSecret = String(process.env.MUSE_WEBHOOK_SECRET || "").trim();
  const allowedSecrets = [apifySecret, museSecret].filter(Boolean);

  if (allowedSecrets.length === 0) {
    return Response.json({ error: "Missing webhook secret configuration" }, { status: 500 });
  }
  const got = getSecret(req);
  if (!got || !allowedSecrets.includes(got)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const ingestionSource: "muse_cc" | "apify" =
    Boolean(museSecret) && got === museSecret ? "muse_cc" : "apify";

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return Response.json({ error: "Expected JSON object payload" }, { status: 400 });
  }

  const body = payload as Record<string, unknown>;
  const action = String(body.action || "submit_adoption").trim().toLowerCase();

  if (action === "mark_adopted") {
    return handleAdoptionWebhookMarkAdopted(body);
  }
  if (action === "update_adoption_photo") {
    return handleAdoptionWebhookUpdatePhoto(body);
  }
  return handleAdoptionWebhookSubmit(body, ingestionSource);
}
