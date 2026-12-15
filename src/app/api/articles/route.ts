export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { assertAdminServer, assertArticleContributorOrAdminServer } from "@/lib/auth/role";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type PetArticleRow = {
  id: string;
  slug: string;
  title: string;
  category: string;
  summary: string | null;
  content: string;
  cover_image_url: string | null;
  author_name: string;
  is_published: boolean;
  published_at: string;
  created_at: string;
  updated_at: string;
};

function makeSlug(rawSlug: string, title: string): string {
  const base = (rawSlug || title)
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\-_]+/gu, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
  return base || `article-${Date.now()}`;
}

function sanitizeHttpUrl(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol === "http:" || u.protocol === "https:") return u.toString();
  } catch {
    return null;
  }
  return null;
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const all = url.searchParams.get("all") === "1";
  const category = String(url.searchParams.get("category") || "").trim();

  if (all) {
    const guard = await assertArticleContributorOrAdminServer();
    if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  const admin = supabaseAdmin();
  let query = admin
    .from("pet_articles")
    .select("*")
    .order("published_at", { ascending: false })
    .limit(100);

  if (!all) {
    query = query.eq("is_published", true);
  }
  if (category && category !== "all") {
    query = query.eq("category", category);
  }

  const { data, error } = await query;
  if (error) {
    if (error.message.includes("pet_articles") || error.code === "42P01") {
      return NextResponse.json({ ok: true, migrationPending: true, items: [] });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    migrationPending: false,
    items: (data ?? []) as PetArticleRow[],
  });
}

export async function POST(req: NextRequest) {
  const guard = await assertArticleContributorOrAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "無效請求" }, { status: 400 });

  const title = String(body.title ?? "").trim();
  const content = String(body.content ?? "").trim();
  if (!title) return NextResponse.json({ error: "請填寫文章標題" }, { status: 400 });
  if (!content) return NextResponse.json({ error: "請填寫文章內容" }, { status: 400 });

  const slug = makeSlug(String(body.slug ?? ""), title);
  const category = String(body.category ?? "日常護理").trim() || "日常護理";
  const summary = String(body.summary ?? "").trim() || content.slice(0, 120);
  const author_name = String(body.author_name ?? "日日寵編輯部").trim() || "日日寵編輯部";
  // Non-admin contributors can ONLY submit drafts (is_published forced to false)
  const is_published = guard.isAdmin ? body.is_published !== false : false;

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("pet_articles")
    .insert({
      slug,
      title,
      category,
      summary,
      content,
      cover_image_url: sanitizeHttpUrl(body.cover_image_url),
      author_name,
      is_published,
      published_at: new Date().toISOString(),
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, item: data as PetArticleRow, isAdmin: guard.isAdmin });
}

export async function PATCH(req: NextRequest) {
  const guard = await assertArticleContributorOrAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const id = String(body?.id ?? "").trim();
  if (!id) return NextResponse.json({ error: "缺少文章 ID" }, { status: 400 });

  const admin = supabaseAdmin();

  // Admin 1-click publish/unpublish toggle
  if (guard.isAdmin && body?.togglePublishOnly === true) {
    const nextPub = body?.is_published === true;
    const { data, error } = await admin
      .from("pet_articles")
      .update({
        is_published: nextPub,
        ...(nextPub ? { published_at: new Date().toISOString() } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, item: data as PetArticleRow });
  }

  // Non-admin contributors can ONLY edit unpublished drafts
  if (!guard.isAdmin) {
    const { data: existing } = await admin
      .from("pet_articles")
      .select("is_published")
      .eq("id", id)
      .maybeSingle();
    if (!existing) return NextResponse.json({ error: "找不到文章" }, { status: 404 });
    if (existing.is_published) {
      return NextResponse.json({ error: "已公開文章只可由管理員修改" }, { status: 403 });
    }
  }

  const title = String(body?.title ?? "").trim();
  const content = String(body?.content ?? "").trim();
  if (!title || !content) {
    return NextResponse.json({ error: "文章標題與內容不能為空" }, { status: 400 });
  }

  const { data, error } = await admin
    .from("pet_articles")
    .update({
      title,
      slug: makeSlug(String(body?.slug ?? ""), title),
      category: String(body?.category ?? "日常護理").trim() || "日常護理",
      summary: String(body?.summary ?? "").trim() || content.slice(0, 120),
      content,
      cover_image_url: sanitizeHttpUrl(body?.cover_image_url),
      author_name: String(body?.author_name ?? "日日寵編輯部").trim() || "日日寵編輯部",
      is_published: guard.isAdmin ? body?.is_published !== false : false,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, item: data as PetArticleRow });
}

export async function DELETE(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) return NextResponse.json({ error: guard.error }, { status: guard.status });

  const id = String(new URL(req.url).searchParams.get("id") || "").trim();
  if (!id) return NextResponse.json({ error: "缺少文章 ID" }, { status: 400 });

  const admin = supabaseAdmin();
  const { error } = await admin.from("pet_articles").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
