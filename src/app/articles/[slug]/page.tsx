export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import type { PetArticleRow } from "@/app/api/articles/route";
import { SiteFooter } from "@/components/SiteFooterNotice";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";
import { supabaseAdmin } from "@/lib/supabase/admin";

async function getArticleBySlug(slug: string): Promise<PetArticleRow | null> {
  const admin = supabaseAdmin();
  const { data } = await admin
    .from("pet_articles")
    .select("*")
    .eq("slug", decodeURIComponent(slug))
    .eq("is_published", true)
    .maybeSingle();
  return (data ?? null) as PetArticleRow | null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const article = await getArticleBySlug(slug);
  if (!article) return { title: "找不到文章｜日日寵 DayDayPet" };
  return {
    title: `${article.title}｜日日寵 寵物小知識`,
    description: article.summary || article.content.slice(0, 120),
    openGraph: {
      title: article.title,
      description: article.summary || article.content.slice(0, 120),
      images: article.cover_image_url ? [{ url: article.cover_image_url }] : undefined,
    },
  };
}

export default async function ArticleDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const article = await getArticleBySlug(slug);
  if (!article) notFound();

  const paragraphs = article.content.split(/\r?\n\r?\n+/).filter((p) => p.trim());

  return (
    <div className="min-h-[100svh] bg-slate-50 text-slate-900">
      <UnifiedSiteHeader />

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <article className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          {article.cover_image_url ? (
            <img
              src={article.cover_image_url}
              alt={article.title}
              className="max-h-[420px] w-full object-cover"
            />
          ) : null}

          <div className="p-6 sm:p-10">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span className="rounded-full bg-emerald-100 px-3 py-1 text-emerald-800">{article.category}</span>
              <span className="text-slate-500">✍️ {article.author_name}</span>
              <span className="text-slate-400">· {String(article.published_at || "").slice(0, 10)}</span>
            </div>

            <h1 className="mt-4 text-2xl font-black leading-tight text-slate-900 sm:text-3xl">
              {article.title}
            </h1>

            {article.summary ? (
              <p className="mt-4 rounded-2xl bg-emerald-50/70 p-4 text-sm font-semibold leading-relaxed text-emerald-950">
                {article.summary}
              </p>
            ) : null}

            <div className="mt-6 space-y-4 text-sm font-medium leading-loose text-slate-700 sm:text-base">
              {paragraphs.map((para, idx) => (
                <p key={idx} className="whitespace-pre-line">
                  {para}
                </p>
              ))}
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-6">
              <Link
                href="/articles"
                className="rounded-2xl bg-slate-100 px-4 py-2.5 text-xs font-black text-slate-700 hover:bg-slate-200"
              >
                ← 睇更多寵物小知識
              </Link>
              <Link
                href="/?mode=life"
                className="rounded-2xl bg-emerald-600 px-4 py-2.5 text-xs font-black text-white shadow-sm hover:bg-emerald-700"
              >
                🗺️ 探索全港寵物指南地圖
              </Link>
            </div>
          </div>
        </article>
      </main>

      <SiteFooter />
    </div>
  );
}
