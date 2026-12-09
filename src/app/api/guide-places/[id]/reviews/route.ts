export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";

import { assertAdminServer, getAdminSourceServer, getSignedInUserServer } from "@/lib/auth/role";
import { supabaseAdmin } from "@/lib/supabase/admin";

type ReviewRow = {
  id: string;
  place_id: string;
  user_id: string;
  author_name: string;
  author_avatar_url: string | null;
  rating: number;
  content: string;
  is_hidden: boolean;
  merchant_reply: string | null;
  merchant_replied_at: string | null;
  merchant_replied_by: string | null;
  created_at: string;
  updated_at: string;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: string) {
  return UUID_RE.test(value.trim());
}

async function resolveViewerContext(placeId: string) {
  const user = await getSignedInUserServer();
  if (!user) {
    return { user: null, isAdmin: false, isMerchant: false };
  }

  const adminSource = await getAdminSourceServer(user.id, user.email);
  const isAdmin = adminSource !== "none";

  const admin = supabaseAdmin();
  const { data: place } = await admin
    .from("guide_places")
    .select("merchant_id")
    .eq("id", placeId)
    .maybeSingle();

  const isMerchant = Boolean(place?.merchant_id && String(place.merchant_id) === user.id);
  return { user, isAdmin, isMerchant };
}

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const placeId = String(id || "").trim();
  if (!isUuid(placeId)) {
    return NextResponse.json({ error: "Invalid place id" }, { status: 400 });
  }

  const viewer = await resolveViewerContext(placeId);
  const admin = supabaseAdmin();

  let query = admin
    .from("guide_place_reviews")
    .select(
      "id,place_id,user_id,author_name,author_avatar_url,rating,content,is_hidden,merchant_reply,merchant_replied_at,merchant_replied_by,created_at,updated_at",
    )
    .eq("place_id", placeId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (!viewer.isAdmin) {
    query = query.eq("is_hidden", false);
  }

  const { data, error } = await query;
  if (error) {
    if (error.message.includes("guide_place_reviews")) {
      return NextResponse.json({
        reviews: [],
        summary: { count: 0, averageRating: null },
        viewer: {
          userId: viewer.user?.id ?? null,
          isAdmin: viewer.isAdmin,
          isMerchant: viewer.isMerchant,
        },
        migrationPending: true,
      });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const reviews = (data ?? []) as ReviewRow[];
  const visibleReviews = reviews.filter((r) => !r.is_hidden);
  const count = visibleReviews.length;
  const averageRating =
    count > 0
      ? Number((visibleReviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / count).toFixed(1))
      : null;

  return NextResponse.json({
    reviews,
    summary: { count, averageRating },
    viewer: {
      userId: viewer.user?.id ?? null,
      isAdmin: viewer.isAdmin,
      isMerchant: viewer.isMerchant,
    },
  });
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const placeId = String(id || "").trim();
  if (!isUuid(placeId)) {
    return NextResponse.json({ error: "Invalid place id" }, { status: 400 });
  }

  const user = await getSignedInUserServer();
  if (!user) {
    return NextResponse.json({ error: "請先登入會員再發表評論。" }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as { rating?: unknown; content?: unknown } | null;
  const rating = Math.round(Number(body?.rating));
  const content = String(body?.content ?? "").trim();

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return NextResponse.json({ error: "請選擇 1 至 5 星評分。" }, { status: 400 });
  }
  if (content.length < 2 || content.length > 1000) {
    return NextResponse.json({ error: "評論內容需為 2 至 1000 字。" }, { status: 400 });
  }

  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const fullName = typeof meta.full_name === "string" ? meta.full_name.trim() : "";
  const emailName = user.email ? user.email.split("@")[0] : "";
  const authorName = fullName || emailName || "日日寵會員";
  const authorAvatarUrl =
    typeof meta.avatar_url === "string"
      ? meta.avatar_url
      : typeof meta.picture === "string"
        ? meta.picture
        : null;

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("guide_place_reviews")
    .insert({
      place_id: placeId,
      user_id: user.id,
      author_name: authorName,
      author_avatar_url: authorAvatarUrl,
      rating,
      content,
    })
    .select(
      "id,place_id,user_id,author_name,author_avatar_url,rating,content,is_hidden,merchant_reply,merchant_replied_at,merchant_replied_by,created_at,updated_at",
    )
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, review: data as ReviewRow });
}

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const placeId = String(id || "").trim();
  if (!isUuid(placeId)) {
    return NextResponse.json({ error: "Invalid place id" }, { status: 400 });
  }

  const viewer = await resolveViewerContext(placeId);
  if (!viewer.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as
    | {
        reviewId?: string;
        action?: "merchant_reply" | "admin_update";
        merchantReply?: string;
        content?: string;
        rating?: number;
        isHidden?: boolean;
      }
    | null;

  const reviewId = String(body?.reviewId ?? "").trim();
  if (!isUuid(reviewId)) {
    return NextResponse.json({ error: "Invalid reviewId" }, { status: 400 });
  }

  const action = body?.action;
  const admin = supabaseAdmin();

  if (action === "merchant_reply") {
    // Merchants can ONLY post/update official replies — never edit or delete user reviews.
    if (!viewer.isMerchant && !viewer.isAdmin) {
      return NextResponse.json({ error: "只有已認證商戶或管理員可以官方名義回覆評論。" }, { status: 403 });
    }
    const replyText = String(body?.merchantReply ?? "").trim();
    if (replyText.length < 1 || replyText.length > 1000) {
      return NextResponse.json({ error: "官方回覆內容需為 1 至 1000 字。" }, { status: 400 });
    }

    const { data, error } = await admin
      .from("guide_place_reviews")
      .update({
        merchant_reply: replyText,
        merchant_replied_at: new Date().toISOString(),
        merchant_replied_by: viewer.user.id,
      })
      .eq("id", reviewId)
      .eq("place_id", placeId)
      .select(
        "id,place_id,user_id,author_name,author_avatar_url,rating,content,is_hidden,merchant_reply,merchant_replied_at,merchant_replied_by,created_at,updated_at",
      )
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, review: data as ReviewRow });
  }

  if (action === "admin_update") {
    if (!viewer.isAdmin) {
      return NextResponse.json({ error: "只有平台管理員可以修改或隱藏評論。" }, { status: 403 });
    }

    const updatePayload: Record<string, unknown> = {};
    if (body?.content !== undefined) {
      const nextContent = String(body.content).trim();
      if (nextContent.length < 2 || nextContent.length > 1000) {
        return NextResponse.json({ error: "評論內容需為 2 至 1000 字。" }, { status: 400 });
      }
      updatePayload.content = nextContent;
    }
    if (body?.rating !== undefined) {
      const nextRating = Math.round(Number(body.rating));
      if (!Number.isInteger(nextRating) || nextRating < 1 || nextRating > 5) {
        return NextResponse.json({ error: "評分需為 1 至 5 星。" }, { status: 400 });
      }
      updatePayload.rating = nextRating;
    }
    if (typeof body?.isHidden === "boolean") {
      updatePayload.is_hidden = body.isHidden;
    }
    if (body?.merchantReply !== undefined) {
      const nextReply = String(body.merchantReply).trim();
      updatePayload.merchant_reply = nextReply || null;
      updatePayload.merchant_replied_at = nextReply ? new Date().toISOString() : null;
      updatePayload.merchant_replied_by = nextReply ? viewer.user.id : null;
    }

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }

    const { data, error } = await admin
      .from("guide_place_reviews")
      .update(updatePayload)
      .eq("id", reviewId)
      .eq("place_id", placeId)
      .select(
        "id,place_id,user_id,author_name,author_avatar_url,rating,content,is_hidden,merchant_reply,merchant_replied_at,merchant_replied_by,created_at,updated_at",
      )
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, review: data as ReviewRow });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}

export async function DELETE(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  // Strictly platform admins only — clinics/merchants can NEVER delete reviews.
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const { id } = await ctx.params;
  const placeId = String(id || "").trim();
  const url = new URL(req.url);
  const reviewId = String(url.searchParams.get("reviewId") || "").trim();

  if (!isUuid(placeId) || !isUuid(reviewId)) {
    return NextResponse.json({ error: "Invalid place id or reviewId" }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const { error } = await admin
    .from("guide_place_reviews")
    .delete()
    .eq("id", reviewId)
    .eq("place_id", placeId);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
