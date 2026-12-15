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

  const parseImageBlock = (block: string): { alt: string; url: string } | null => {
    const trimmed = block.trim();
    const mdMatch = trimmed.match(/^!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)$/);
    if (mdMatch) {
      return { alt: mdMatch[1].trim(), url: mdMatch[2].trim() };
    }
    if (/^https?:\/\/\S+\.(?:jpg|jpeg|png|webp|gif)(?:\?\S*)?$/i.test(trimmed)) {
      return { alt: "", url: trimmed };
    }
    return null;
  };

  return (
    <div className="min-h-[100svh] bg-slate-50 text-slate-900">
      <UnifiedSiteHeader activeNav="articles" />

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
              <p className="mt-4 rounded-2xl bg-emerald-50/70 p-4 text-base font-semibold leading-relaxed text-emerald-950">
                {article.summary}
              </p>
            ) : null}

            <div className="mt-6 space-y-5 text-base font-medium leading-loose text-slate-800">
              {paragraphs.map((para, idx) => {
                const imgBlock = parseImageBlock(para);
                if (imgBlock) {
                  const caption =
                    imgBlock.alt && imgBlock.alt !== "圖片說明" ? imgBlock.alt : "";
                  return (
                    <figure key={idx} className="my-4 overflow-hidden rounded-2xl border border-slate-100 bg-slate-50/60">
                      <img
                        src={imgBlock.url}
                        alt={caption || article.title}
                        className="max-h-[520px] w-full object-contain bg-slate-50"
                        loading="lazy"
                      />
                      {caption ? (
                        <figcaption className="px-4 py-2 text-center text-sm font-medium text-slate-500">
                          {caption}
                        </figcaption>
                      ) : null}
                    </figure>
                  );
                }
                return (
                  <p key={idx} className="whitespace-pre-line">
                    {para}
                  </p>
                );
              })}
            </div>

            <div className="mt-8 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm font-medium leading-relaxed text-slate-600">
              ⚠️ 溫馨提示：本專欄文章僅供一般資訊參考，並不構成獸醫醫療診斷或專業治療建議。如毛孩身體不適或遇上緊急情況，請盡快聯絡香港註冊獸醫診所。
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-6">
              <Link
                href="/articles"
                className="inline-flex min-h-[44px] items-center rounded-2xl bg-slate-100 px-5 py-2.5 text-sm font-black text-slate-700 hover:bg-slate-200"
              >
                ← 睇更多寵物小知識
              </Link>
              <Link
                href="/?mode=life"
                className="inline-flex min-h-[44px] items-center rounded-2xl bg-emerald-600 px-5 py-2.5 text-sm font-black text-white shadow-sm hover:bg-emerald-700"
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
