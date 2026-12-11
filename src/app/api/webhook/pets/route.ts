export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { createNotificationDispatchLog } from "@/lib/notifications/dispatch-log";
import {
  geocodeHongKongServer,
  parsePetPostWithAi,
  persistRemoteImageToSupabase,
} from "@/lib/pets/ai-post-parser";
import type { PetInsert } from "@/lib/pets/db";
import { normalizeApifyPayload, selectBalancedWebhookBatch } from "@/lib/pets/normalize";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getSystemSettings, renderSystemTemplate } from "@/lib/system-settings/server";
import { sendAdminWhatsAppAlert, sendWhatsAppText } from "@/lib/whatsapp/client";

const MAX_ITEMS_PER_WEBHOOK = 25;

function getSecret(req: Request) {
  const header =
    req.headers.get("x-webhook-secret") ??
    req.headers.get("x-apify-webhook-secret") ??
    req.headers.get("authorization");
  if (!header) return null;
  const m = header.match(/^Bearer\s+(.+)$/i);
  return (m?.[1] ?? header).trim();
}

function pickDatasetId(payload: Record<string, unknown>) {
  const resource = payload.resource as Record<string, unknown> | undefined;
  const data = payload.data as Record<string, unknown> | undefined;
  const eventData = payload.eventData as Record<string, unknown> | undefined;
  const eventResource = eventData?.resource as Record<string, unknown> | undefined;

  const candidate =
    resource?.defaultDatasetId ??
    payload.defaultDatasetId ??
    data?.defaultDatasetId ??
    eventResource?.defaultDatasetId ??
    null;

  return typeof candidate === "string" && candidate.trim() ? candidate.trim() : null;
}

async function fetchApifyDatasetItems(datasetId: string) {
  const token = process.env.APIFY_API_TOKEN;
  if (!token) return null;
  const params = new URLSearchParams({
    token,
    clean: "true",
    format: "json",
  });
  const url = `https://api.apify.com/v2/datasets/${encodeURIComponent(datasetId)}/items?${params.toString()}`;
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    const json = await res.json();
    return Array.isArray(json) ? json : null;
  } catch {
    return null;
  }
}

function resolveAdminDashboardUrl(req: Request): string {
  const base =
    String(process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || "").trim() ||
    req.headers.get("origin") ||
    "https://daydaypet.hk";
  return `${base.replace(/\/+$/, "")}/admin/dashboard`;
}

function normalizeHkPhone8(raw: unknown): string {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length === 8) return digits;
  if (digits.length === 11 && digits.startsWith("852")) return digits.slice(3);
  return digits.length >= 8 ? digits.slice(-8) : "";
}

async function findExistingPetForAction(
  supabase: ReturnType<typeof supabaseAdmin>,
  body: Record<string, unknown>,
) {
  const id = typeof body.id === "string" ? body.id.trim() : "";
  const sourceUrl = typeof body.sourceUrl === "string" ? body.sourceUrl.trim() : "";
  const phone8 = normalizeHkPhone8(body.phone);
  const petName = typeof body.petName === "string" ? body.petName.trim() : "";

  if (id) {
    const { data } = await supabase
      .from("pets")
      .select("id,pet_name,status,timeline,location,district,latitude,longitude,image_url,phone,source_url")
      .eq("id", id)
      .maybeSingle();
    if (data) return data;
  }

  if (sourceUrl) {
    const { data } = await supabase
      .from("pets")
      .select("id,pet_name,status,timeline,location,district,latitude,longitude,image_url,phone,source_url")
      .or(`source_url.eq.${sourceUrl},source_link.eq.${sourceUrl}`)
      .order("created_at", { ascending: false })
      .limit(1);
    if (data?.[0]) return data[0];
  }

  if (phone8 || petName) {
    const { data } = await supabase
      .from("pets")
      .select("id,pet_name,status,timeline,location,district,latitude,longitude,image_url,phone,source_url")
      .neq("status", "resolved")
      .order("created_at", { ascending: false })
      .limit(100);
    const rows = data ?? [];
    if (phone8) {
      const byPhone = rows.find((r) => normalizeHkPhone8(r.phone) === phone8);
      if (byPhone) return byPhone;
    }
    if (petName) {
      const needle = petName.toLowerCase();
      const byName = rows.find((r) => String(r.pet_name || "").toLowerCase().includes(needle));
      if (byName) return byName;
    }
  }

  return null;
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

  // Handle single-object command actions: "update" or "mark_reunited"
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const body = payload as Record<string, unknown>;
    const action = typeof body.action === "string" ? body.action.trim().toLowerCase() : "";

    if (action === "update" || action === "mark_reunited") {
      const supabase = supabaseAdmin();
      const target = await findExistingPetForAction(supabase, body);
      if (!target) {
        return Response.json(
          { ok: false, action, error: "找不到對應的案件（請提供有效的 sourceUrl、id 或聯絡電話）" },
          { status: 404 },
        );
      }

      if (action === "mark_reunited") {
        const note = typeof body.note === "string" ? body.note.trim() : typeof body.reason === "string" ? body.reason.trim() : "";
        const curTimeline = Array.isArray(target.timeline) ? [...target.timeline] : [];
        const alreadyFlagged = curTimeline.some((e: { text?: string }) =>
          String(e?.text || "").includes("回報疑似已尋回"),
        );
        if (!alreadyFlagged) {
          curTimeline.push({
            time: new Date().toISOString(),
            text: `🐱 來源：Muse CC 回報疑似已尋回${note ? `（${note}）` : ""} — 請管理員確認並一鍵結案`,
          });
          const { error: flagErr } = await supabase
            .from("pets")
            .update({ timeline: curTimeline })
            .eq("id", target.id);
          if (flagErr) {
            return Response.json({ ok: false, action, error: flagErr.message }, { status: 500 });
          }
        }
        return Response.json({
          ok: true,
          action: "mark_reunited",
          id: target.id,
          petName: target.pet_name,
          status: target.status,
          flaggedForAdminConfirm: true,
          alreadyFlagged,
        });
      }

      // action === "update": enrich image, location/coords, district, features, phone, petName
      const patch: Record<string, unknown> = {};
      const updatedFields: string[] = [];

      if (typeof body.imageUrl === "string" && body.imageUrl.trim()) {
        const stored = await persistRemoteImageToSupabase(body.imageUrl.trim(), "fb-webhook");
        if (stored) {
          patch.image_url = stored;
          updatedFields.push("image_url");
        }
      }
      const nextLocation = typeof body.location === "string" ? body.location.trim() : "";
      const nextDistrict = typeof body.district === "string" ? body.district.trim() : "";
      if (nextLocation) {
        patch.location = nextLocation;
        updatedFields.push("location");
      }
      if (nextDistrict) {
        patch.district = nextDistrict;
        updatedFields.push("district");
      }
      if (nextLocation || nextDistrict) {
        const geo = await geocodeHongKongServer(
          nextLocation || String(target.location || ""),
          nextDistrict || (target.district ? String(target.district) : null),
        );
        if (geo) {
          patch.latitude = geo.lat;
          patch.longitude = geo.lng;
          patch.manual_address = null;
          updatedFields.push("latitude", "longitude");
        }
      }
      if (typeof body.features === "string" && body.features.trim()) {
        patch.features = body.features.trim();
        updatedFields.push("features");
      }
      if (typeof body.phone === "string" && body.phone.trim()) {
        patch.phone = body.phone.trim();
        updatedFields.push("phone");
      }
      if (typeof body.petName === "string" && body.petName.trim()) {
        patch.pet_name = body.petName.trim();
        updatedFields.push("pet_name");
      }

      if (updatedFields.length === 0) {
        return Response.json({
          ok: true,
          action: "update",
          id: target.id,
          updatedFields: [],
          message: "沒有可更新的欄位（若傳入 imageUrl 請確認是直接圖片連結）",
        });
      }

      const { error: updErr } = await supabase.from("pets").update(patch).eq("id", target.id);
      if (updErr) {
        return Response.json({ ok: false, action, error: updErr.message }, { status: 500 });
      }
      return Response.json({
        ok: true,
        action: "update",
        id: target.id,
        petName: (patch.pet_name as string) || target.pet_name,
        updatedFields,
      });
    }
  }

  const firstPass = normalizeApifyPayload(payload);
  const datasetId =
    firstPass.items.length === 0 && payload && typeof payload === "object"
      ? pickDatasetId(payload as Record<string, unknown>)
      : null;
  const fetchedItems = datasetId ? await fetchApifyDatasetItems(datasetId) : null;
  const { items: normalized, rejected } = fetchedItems
    ? normalizeApifyPayload(fetchedItems)
    : firstPass;

  const batch = selectBalancedWebhookBatch(normalized, MAX_ITEMS_PER_WEBHOOK);
  if (batch.length === 0) {
    return Response.json({
      ok: true,
      received: 0,
      rejected,
      duplicatesSkipped: 0,
      filteredOut: 0,
      inserted: 0,
      missingCoords: 0,
      datasetFetched: Boolean(fetchedItems),
    });
  }

  const supabase = supabaseAdmin();
  const sourceUrls = Array.from(new Set(batch.map((i) => i.sourceUrl).filter(Boolean)));
  const existingSet = new Set<string>();
  if (sourceUrls.length > 0) {
    const { data: existingRows } = await supabase
      .from("pets")
      .select("source_url")
      .in("source_url", sourceUrls);
    for (const row of existingRows ?? []) {
      const url = typeof row.source_url === "string" ? row.source_url.trim() : "";
      if (url) existingSet.add(url);
    }
  }

  // Load recent 7 days cases for cross-group deduplication (same 8-digit HK phone + same pet_type)
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data: recentRows } = await supabase
    .from("pets")
    .select("phone,pet_type")
    .gte("created_at", sevenDaysAgo)
    .limit(500);
  const recentPhoneTypeSet = new Set<string>();
  for (const r of recentRows ?? []) {
    const p8 = normalizeHkPhone8(r.phone);
    const pt = String(r.pet_type || "").trim().toLowerCase();
    if (p8 && pt) recentPhoneTypeSet.add(`${p8}:${pt}`);
  }

  const freshItems = batch.filter((i) => !existingSet.has(i.sourceUrl));
  let duplicatesSkipped = batch.length - freshItems.length;

  const rowsToInsert: PetInsert[] = [];
  const filteredOutReasons: Array<{ sourceUrl: string; reason: string }> = [];
  let missingCoords = 0;

  for (const item of freshItems) {
    const rawText = [
      item.petName !== "（未命名）" ? item.petName : "",
      item.features,
      item.location,
      item.district || "",
    ]
      .filter(Boolean)
      .join("\n");

    const parsed = await parsePetPostWithAi({
      text: rawText,
      sourceUrl: item.sourceUrl,
      imageUrl: item.imageUrl,
      postedAt: item.lostTime || null,
      groupName: item.sourceLabel || null,
    });

    if (!parsed.is_relevant) {
      filteredOutReasons.push({
        sourceUrl: item.sourceUrl,
        reason: parsed.reject_reason || "非有效走失／目擊求助帖文",
      });
      continue;
    }

    const finalPhone = parsed.phone || item.phone || "";
    const phone8 = normalizeHkPhone8(finalPhone);
    const dedupPhoneKey = phone8 && parsed.pet_type ? `${phone8}:${parsed.pet_type.toLowerCase()}` : "";
    if (dedupPhoneKey && recentPhoneTypeSet.has(dedupPhoneKey)) {
      duplicatesSkipped += 1;
      continue;
    }
    if (dedupPhoneKey) recentPhoneTypeSet.add(dedupPhoneKey);

    const effectiveDistrict = item.district || parsed.district || null;
    let lat: number | null = Number.isFinite(item.lat) ? item.lat : null;
    let lng: number | null = Number.isFinite(item.lng) ? item.lng : null;

    if (lat == null || lng == null) {
      const geo = await geocodeHongKongServer(parsed.location || item.location || "", effectiveDistrict);
      if (geo) {
        lat = geo.lat;
        lng = geo.lng;
      } else {
        missingCoords += 1;
      }
    }

    const storedImageUrl = await persistRemoteImageToSupabase(item.imageUrl, "fb-webhook");

    const webhookSourceType =
      parsed.case_type === "found_rescued"
        ? "repost_rescued"
        : parsed.case_type === "spotted_unrescued"
          ? "repost_sighting"
          : "repost_owner";

    rowsToInsert.push({
      user_id: null,
      pet_name: parsed.pet_name || item.petName || "（未命名）",
      pet_type: parsed.pet_type,
      breed: parsed.breed,
      location: parsed.location || item.location || effectiveDistrict || "",
      manual_address: lat == null || lng == null ? parsed.location || item.location || null : null,
      district: effectiveDistrict,
      lost_time: parsed.lost_time || item.lostTime || new Date().toISOString(),
      features: parsed.features || item.features || "",
      phone: finalPhone,
      enable_privacy: true,
      image_url: storedImageUrl,
      source_url: item.sourceUrl,
      source_type: webhookSourceType,
      source_link: item.sourceUrl || null,
      timeline: [
        {
          time: new Date().toISOString(),
          text:
            ingestionSource === "muse_cc"
              ? `🐱 來源：Muse CC 助理自動收料${item.sourceLabel ? `（${item.sourceLabel}）` : ""}`
              : `🌐 來源：Apify 自動收料${item.sourceLabel ? `（${item.sourceLabel}）` : ""}`,
        },
      ],
      case_type: parsed.case_type,
      status: "pending",
      latitude: lat,
      longitude: lng,
    });
  }

  let insertedRows: Array<{ id: string; pet_name: string; features: string | null }> = [];
  if (rowsToInsert.length > 0) {
    const { data, error } = await supabase
      .from("pets")
      .upsert(rowsToInsert, { onConflict: "source_url" })
      .select("id,pet_name,features");
    if (error) {
      return Response.json({ error: error.message }, { status: 500 });
    }
    insertedRows = (data ?? []) as Array<{ id: string; pet_name: string; features: string | null }>;
  }

  let adminWhatsappSent = 0;
  if (insertedRows.length > 0) {
    try {
      const settings = await getSystemSettings();
      const adminWhatsappNumber = settings.admin_whatsapp_number.value;
      const adminTemplate = settings.template_admin_notification.value;
      const adminUrl = resolveAdminDashboardUrl(req);

      if (adminWhatsappNumber) {
        const first = insertedRows[0];
        const summaryName =
          insertedRows.length === 1
            ? first.pet_name
            : `${first.pet_name} 等共 ${insertedRows.length} 宗 FB 自動匯入個案`;
        const summaryFeatures =
          insertedRows.length === 1
            ? first.features || "來自 Facebook 群組自動抓取"
            : insertedRows
                .slice(0, 5)
                .map((r, idx) => `${idx + 1}. ${r.pet_name}`)
                .join("、");

        const message = renderSystemTemplate(adminTemplate, {
          pet_name: summaryName,
          description: summaryFeatures,
          admin_url: adminUrl,
        });

        const whatsappResult =
          adminWhatsappNumber && /\d{8}/.test(adminWhatsappNumber)
            ? await sendWhatsAppText(adminWhatsappNumber, message)
            : await sendAdminWhatsAppAlert(message);
        if (whatsappResult.ok) adminWhatsappSent = 1;

        await createNotificationDispatchLog({
          petId: first.id,
          ownerUserId: null,
          channel: "whatsapp_admin_pending_report",
          status: whatsappResult.ok ? "sent" : "failed",
          metadata: {
            source: "fb_apify_webhook",
            batchCount: insertedRows.length,
            receiverLabel: "管理員 WhatsApp (FB 自動抓取)",
            receiverContact: adminWhatsappNumber,
            templateKey: "template_admin_notification",
            reason: whatsappResult.ok ? null : whatsappResult.reason,
          },
        }).catch(() => {});
      }
    } catch (error) {
      console.warn("[webhook/pets] admin WhatsApp notify failed:", error);
    }
  }

  return Response.json({
    ok: true,
    received: batch.length,
    rejected,
    duplicatesSkipped,
    filteredOut: filteredOutReasons.length,
    filteredOutReasons: filteredOutReasons.slice(0, 10),
    inserted: insertedRows.length,
    missingCoords,
    adminWhatsappSent,
    datasetFetched: Boolean(fetchedItems),
  });
}
