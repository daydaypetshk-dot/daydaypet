import { randomUUID } from "node:crypto";

import {
  extractAdoptionFbPostToken,
  loadAdoptionPostMetaMap,
  normalizeAdoptionSocialUrl,
  notifyAdminAdoptionEvent,
  sanitizeFeeItems,
  sanitizeScontentImageUrl,
  upsertAdoptionPostMeta,
  type AdoptionFeeType,
} from "@/lib/adoptions/meta";
import { getCanonicalSiteUrl } from "@/lib/email/resend";
import { persistRemoteImageToSupabase } from "@/lib/pets/ai-post-parser";
import { supabaseAdmin } from "@/lib/supabase/admin";

const PET_IMAGES_BUCKET = "pet-images";
const MAX_ADOPTION_IMAGE_BYTES = 5 * 1024 * 1024;

function sanitizeDirectAdoptionImageUrl(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const host = u.hostname.toLowerCase();
    // Reject social HTML wrapper pages (not direct image assets)
    if (
      /^(www\.|m\.|mbasic\.|web\.)?(facebook|fb|instagram|threads)\.(com|net)$/i.test(host)
    ) {
      return null;
    }
    return u.toString();
  } catch {
    return null;
  }
}

async function downloadAndStoreAdoptionImage(
  rawImageUrl: unknown,
): Promise<{ ok: true; storedUrl: string } | { ok: false; reason: string }> {
  const directUrl = sanitizeDirectAdoptionImageUrl(rawImageUrl);
  if (!directUrl) {
    return { ok: false, reason: "invalid_image_url" };
  }

  const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  if (supabaseUrl && directUrl.startsWith(supabaseUrl)) {
    return { ok: true, storedUrl: directUrl };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(directUrl, {
      cache: "no-store",
      signal: controller.signal,
      headers: {
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
        accept: "image/webp,image/png,image/jpeg,image/*;q=0.8",
      },
    });
    if (!res.ok) {
      return { ok: false, reason: `image_fetch_http_${res.status}` };
    }
    const rawContentType = (res.headers.get("content-type") || "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    if (rawContentType && !rawContentType.startsWith("image/")) {
      return { ok: false, reason: `invalid_content_type_${rawContentType}` };
    }
    const mimeType =
      rawContentType === "image/png" ||
      rawContentType === "image/webp" ||
      rawContentType === "image/jpeg" ||
      rawContentType === "image/jpg"
        ? rawContentType === "image/jpg"
          ? "image/jpeg"
          : rawContentType
        : "image/jpeg";
    const buffer = Buffer.from(await res.arrayBuffer());
    if (!buffer.length || buffer.length > MAX_ADOPTION_IMAGE_BYTES) {
      return { ok: false, reason: !buffer.length ? "empty_image" : "image_too_large" };
    }

    const ext = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
    const filePath = `adoption-webhook/${Date.now()}-${randomUUID()}.${ext}`;
    const admin = supabaseAdmin();
    const { error: uploadError } = await admin.storage
      .from(PET_IMAGES_BUCKET)
      .upload(filePath, buffer, {
        cacheControl: "31536000",
        upsert: false,
        contentType: mimeType,
      });
    if (uploadError) {
      return { ok: false, reason: `storage_upload_failed: ${uploadError.message}` };
    }
    const { data } = admin.storage.from(PET_IMAGES_BUCKET).getPublicUrl(filePath);
    if (!data?.publicUrl) {
      return { ok: false, reason: "storage_public_url_missing" };
    }
    return { ok: true, storedUrl: data.publicUrl };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : "image_download_failed",
    };
  } finally {
    clearTimeout(timeout);
  }
}

function normalizeSpecies(raw: unknown): "cat" | "dog" | "rabbit" | "bird" | "other" {
  const s = String(raw ?? "").trim().toLowerCase();
  if (s === "cat" || s.includes("貓")) return "cat";
  if (s === "dog" || s.includes("狗") || s.includes("犬")) return "dog";
  if (s === "rabbit" || s.includes("兔")) return "rabbit";
  if (s === "bird" || s.includes("雀") || s.includes("鳥") || s.includes("鸚鵡")) return "bird";
  return "other";
}

function normalizeGender(raw: unknown): "male" | "female" | "unknown" {
  const s = String(raw ?? "").trim().toLowerCase();
  if (s === "male" || s === "m" || s.includes("男") || s.includes("仔") || s.includes("公")) {
    return "male";
  }
  if (s === "female" || s === "f" || s.includes("女") || s.includes("囡") || s.includes("母")) {
    return "female";
  }
  return "unknown";
}

function parseFeePayload(body: Record<string, unknown>): {
  feeType: AdoptionFeeType;
  feeItems: Array<{ item: string; amount: string }>;
  feeNote: string | null;
} {
  const rawFeeType = String(body.feeType ?? body.fee_type ?? body.adoptionFeeType ?? "").trim().toLowerCase();
  const feeItems = sanitizeFeeItems(body.feeItems ?? body.fee_items ?? body.adoptionFeeItems);
  const feeNote = String(body.feeNote ?? body.fee_note ?? body.adoptionFeeNote ?? "").trim() || null;

  let feeType: AdoptionFeeType = "free";
  if (
    rawFeeType === "paid" ||
    rawFeeType === "charged" ||
    rawFeeType === "收費" ||
    body.isPaid === true ||
    body.hasFee === true ||
    feeItems.length > 0
  ) {
    feeType = "paid";
  }
  return { feeType, feeItems, feeNote };
}

function matchesSourceUrl(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const na = normalizeAdoptionSocialUrl(a);
  const nb = normalizeAdoptionSocialUrl(b);
  if (na && nb && na === nb) return true;
  const ta = extractAdoptionFbPostToken(a);
  const tb = extractAdoptionFbPostToken(b);
  if (ta && tb && ta === tb) return true;
  return false;
}

export async function handleAdoptionWebhookSubmit(
  body: Record<string, unknown>,
  ingestionSource: "muse_cc" | "apify",
): Promise<Response> {
  const supabase = supabaseAdmin();
  const petName = String(body.petName ?? body.pet_name ?? body.name ?? "").trim();
  const sourceUrl = String(
    body.sourceUrl ?? body.source_url ?? body.postUrl ?? body.externalApplyUrl ?? body.external_apply_url ?? "",
  ).trim();
  const organizationName = String(
    body.organizationName ?? body.organization_name ?? body.sourceOrg ?? body.source_org ?? "",
  ).trim();
  const story = String(body.story ?? body.description ?? body.intro ?? body.features ?? "").trim();
  const contactInfo = String(body.contactInfo ?? body.contact_info ?? body.contact ?? body.phone ?? "").trim() || null;
  const district = String(body.district ?? body.location ?? "全港").trim() || "全港";
  const breed = String(body.breed ?? "").trim() || null;
  const ageText = String(body.ageText ?? body.age_text ?? body.age ?? "").trim() || null;
  const species = normalizeSpecies(body.species ?? body.petType ?? body.pet_type);
  const gender = normalizeGender(body.gender ?? body.sex);
  const { feeType, feeItems, feeNote } = parseFeePayload(body);

  if (!petName) {
    return Response.json({ ok: false, error: "缺少動物名（petName）" }, { status: 400 });
  }
  if (!sourceUrl) {
    return Response.json({ ok: false, error: "缺少原帖連結（sourceUrl）" }, { status: 400 });
  }
  if (!organizationName) {
    return Response.json({ ok: false, error: "缺少來源機構名稱（organizationName）" }, { status: 400 });
  }

  // Duplicate sourceUrl check (consistent with SOS webhook alreadyFlagged/duplicate pattern)
  const [metaMap, existingRowsRes] = await Promise.all([
    loadAdoptionPostMetaMap(),
    supabase
      .from("pet_adoptions")
      .select("id,pet_name,status,external_apply_url,organization_name")
      .order("created_at", { ascending: false })
      .limit(2000),
  ]);

  const existingRows = existingRowsRes.data ?? [];
  const duplicateRow = existingRows.find((r) => {
    const meta = metaMap[r.id];
    return (
      matchesSourceUrl(meta?.source_url, sourceUrl) ||
      matchesSourceUrl(r.external_apply_url, sourceUrl)
    );
  });

  if (duplicateRow) {
    return Response.json({
      ok: true,
      action: "submit_adoption",
      alreadyFlagged: true,
      duplicate: true,
      existingId: duplicateRow.id,
      status: duplicateRow.status,
      message: "相同原帖連結（sourceUrl）已存在於系統，已跳過重複入料。",
    });
  }

  // Only accept direct scontent image URLs; otherwise leave empty
  const validScontentUrl = sanitizeScontentImageUrl(body.imageUrl ?? body.image_url);
  const persistedImageUrl = validScontentUrl
    ? (await persistRemoteImageToSupabase(validScontentUrl, "adoption-webhook")) || validScontentUrl
    : null;

  const nowIso = new Date().toISOString();
  const { data: inserted, error: insertErr } = await supabase
    .from("pet_adoptions")
    .insert({
      user_id: null,
      source_type: "organization",
      status: "pending", // ALWAYS enters pending review
      pet_name: petName,
      species,
      breed,
      gender,
      age_text: ageText,
      district,
      neutered: Boolean(body.neutered),
      vaccinated: Boolean(body.vaccinated),
      microchipped: Boolean(body.microchipped),
      organization_name: organizationName,
      external_apply_url: sourceUrl,
      contact_info: contactInfo,
      story: story || `${organizationName} 待領養${petName}，詳情請參閱原帖連結。`,
      image_url: persistedImageUrl,
      image_urls: persistedImageUrl ? [persistedImageUrl] : [],
    })
    .select("*")
    .single();

  if (insertErr || !inserted) {
    return Response.json(
      { ok: false, error: insertErr?.message || "建立待審批領養帖失敗" },
      { status: 500 },
    );
  }

  await upsertAdoptionPostMeta(inserted.id, {
    source_url: sourceUrl,
    last_verified_at: nowIso,
    fee_type: feeType,
    fee_items: feeItems,
    fee_note: feeNote,
    ingestion_source: ingestionSource === "muse_cc" ? "webhook_muse_cc" : "webhook_apify",
  });

  const siteUrl = getCanonicalSiteUrl();
  const adminUrl = `${siteUrl}/admin/dashboard?tab=adoptions`;
  const feeSummary =
    feeType === "free"
      ? "免費"
      : feeItems.length > 0
        ? `收費（${feeItems.map((f) => `${f.item} ${f.amount}`).join("、")}）`
        : "收費（⚠️ 尚未填寫收費項目，審批前須補齊）";

  await notifyAdminAdoptionEvent({
    telegramText: [
      `❤️【新領養轉貼待審批（${ingestionSource === "muse_cc" ? "cc" : "Apify"}）】`,
      `毛孩：${petName}${breed ? `（${breed}）` : ""} · ${district}`,
      `來源機構：${organizationName}`,
      `領養費：${feeSummary}`,
      `原帖連結：${sourceUrl}`,
      `👉 後台審批：${adminUrl}`,
    ].join("\n"),
    emailSubject: `日日寵 DayDayPet — 新領養轉貼待審批「${petName}」（${organizationName}）`,
    emailHeading: `新領養轉貼入料：${petName}`,
    emailBodyLines: [
      `系統透過自動收料收到一筆新嘅待審批領養刊登：`,
      `毛孩名稱：${petName}${breed ? `（${breed}）` : ""}`,
      `來源機構：${organizationName}`,
      `所在地區：${district}`,
      `領養費：${feeSummary}`,
      `原帖連結：${sourceUrl}`,
      "此紀錄現為「待審批」狀態，須經管理員核實並批准後先會喺前台領養牆公開。",
    ],
    ctaLabel: "前往後台審批領養帖",
    ctaPath: "/admin/dashboard?tab=adoptions",
  });

  return Response.json({
    ok: true,
    action: "submit_adoption",
    inserted: true,
    id: inserted.id,
    status: "pending",
    imageAccepted: Boolean(persistedImageUrl),
    feeType,
    feeItemsCount: feeItems.length,
  });
}

export async function handleAdoptionWebhookMarkAdopted(
  body: Record<string, unknown>,
): Promise<Response> {
  const supabase = supabaseAdmin();
  const id = String(body.id ?? body.adoptionId ?? body.adoption_id ?? "").trim();
  const sourceUrl = String(body.sourceUrl ?? body.source_url ?? body.postUrl ?? "").trim();
  const petName = String(body.petName ?? body.pet_name ?? "").trim();
  const organizationName = String(body.organizationName ?? body.organization_name ?? "").trim();

  const [metaMap, rowsRes] = await Promise.all([
    loadAdoptionPostMetaMap(),
    supabase
      .from("pet_adoptions")
      .select("id,pet_name,status,external_apply_url,organization_name")
      .order("created_at", { ascending: false })
      .limit(2000),
  ]);

  const rows = rowsRes.data ?? [];
  let target = id ? rows.find((r) => r.id === id) : undefined;

  if (!target && sourceUrl) {
    target = rows.find((r) => {
      const meta = metaMap[r.id];
      return (
        matchesSourceUrl(meta?.source_url, sourceUrl) ||
        matchesSourceUrl(r.external_apply_url, sourceUrl)
      );
    });
  }

  if (!target && petName) {
    const pNeedle = petName.toLowerCase();
    const oNeedle = organizationName.toLowerCase();
    target = rows.find((r) => {
      const samePet = String(r.pet_name || "").trim().toLowerCase() === pNeedle;
      const sameOrg =
        !oNeedle || String(r.organization_name || "").trim().toLowerCase().includes(oNeedle);
      return samePet && sameOrg;
    });
  }

  if (!target) {
    return Response.json(
      { ok: false, action: "mark_adopted", error: "找不到對應嘅領養帖（請提供有效 id 或 sourceUrl）" },
      { status: 404 },
    );
  }

  const nowIso = new Date().toISOString();
  const alreadyAdopted = target.status === "adopted";

  if (!alreadyAdopted) {
    const { error: updErr } = await supabase
      .from("pet_adoptions")
      .update({ status: "adopted" })
      .eq("id", target.id);
    if (updErr) {
      return Response.json({ ok: false, action: "mark_adopted", error: updErr.message }, { status: 500 });
    }
  }

  await upsertAdoptionPostMeta(target.id, {
    last_verified_at: nowIso,
  });

  return Response.json({
    ok: true,
    action: "mark_adopted",
    id: target.id,
    petName: target.pet_name,
    status: "adopted",
    alreadyAdopted,
    lastVerifiedAt: nowIso,
  });
}

export async function handleAdoptionWebhookUpdatePhoto(
  body: Record<string, unknown>,
): Promise<Response> {
  const sourceUrl = String(
    body.sourceUrl ?? body.source_url ?? body.postUrl ?? body.externalApplyUrl ?? body.external_apply_url ?? "",
  ).trim();
  const rawImageUrl = String(body.imageUrl ?? body.image_url ?? "").trim();

  if (!sourceUrl) {
    return Response.json(
      {
        ok: false,
        action: "update_adoption_photo",
        error: "missing_source_url",
        message: "缺少原帖連結（sourceUrl）",
        imageAccepted: false,
      },
      { status: 400 },
    );
  }
  if (!rawImageUrl) {
    return Response.json(
      {
        ok: false,
        action: "update_adoption_photo",
        error: "missing_image_url",
        message: "缺少圖片連結（imageUrl）",
        imageAccepted: false,
      },
      { status: 400 },
    );
  }

  const supabase = supabaseAdmin();
  // Fast-path exact match first, then normalized sourceUrl / meta fallback
  const { data: exactRows } = await supabase
    .from("pet_adoptions")
    .select("id,pet_name,status,external_apply_url,image_url")
    .eq("external_apply_url", sourceUrl)
    .order("created_at", { ascending: false })
    .limit(1);

  let target = exactRows?.[0] ?? null;

  if (!target) {
    const [metaMap, rowsRes] = await Promise.all([
      loadAdoptionPostMetaMap(),
      supabase
        .from("pet_adoptions")
        .select("id,pet_name,status,external_apply_url,image_url")
        .order("created_at", { ascending: false })
        .limit(2000),
    ]);
    const rows = rowsRes.data ?? [];
    target =
      rows.find((r) => {
        const meta = metaMap[r.id];
        return (
          matchesSourceUrl(meta?.source_url, sourceUrl) ||
          matchesSourceUrl(r.external_apply_url, sourceUrl)
        );
      }) ?? null;
  }

  if (!target) {
    return Response.json(
      {
        ok: false,
        action: "update_adoption_photo",
        error: "record_not_found",
        message: "找不到對應嘅領養記錄（唔會新建記錄）",
        imageAccepted: false,
      },
      { status: 404 },
    );
  }

  const stored = await downloadAndStoreAdoptionImage(rawImageUrl);
  if (!stored.ok) {
    return Response.json(
      {
        ok: false,
        action: "update_adoption_photo",
        id: target.id,
        petName: target.pet_name,
        error: stored.reason,
        imageAccepted: false,
      },
      { status: 400 },
    );
  }

  const { error: updErr } = await supabase
    .from("pet_adoptions")
    .update({
      image_url: stored.storedUrl,
      image_urls: [stored.storedUrl],
    })
    .eq("id", target.id);

  if (updErr) {
    return Response.json(
      {
        ok: false,
        action: "update_adoption_photo",
        id: target.id,
        error: updErr.message,
        imageAccepted: false,
      },
      { status: 500 },
    );
  }

  return Response.json({
    ok: true,
    action: "update_adoption_photo",
    id: target.id,
    petName: target.pet_name,
    status: target.status,
    imageAccepted: true,
    imageUrl: stored.storedUrl,
  });
}
