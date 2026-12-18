export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import type { PetArticleRow } from "@/app/api/articles/route";
import { SiteFooter } from "@/components/SiteFooterNotice";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";
import { supabaseAdmin } from "@/lib/supabase/admin";
import ArticleZoomableImage from "./ArticleZoomableImage";

const ARTICLE_CATEGORIES = [
  "全部",
  "寵物食譜",
  "寵物急救",
  "日常護理",
  "行為訓練",
  "健康知識",
  "新手小貼士",
  "季節護理",
  "領養日",
  "毛孩冷知識",
  "寵物頻道推介",
];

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

  const normalizedContent = article.content.replace(
    /([^\n])\n(!\[[^\]]*\]\(https?:\/\/[^\s)]+\))/g,
    "$1\n\n$2",
  ).replace(
    /(!\[[^\]]*\]\(https?:\/\/[^\s)]+\))\n([^\n])/g,
    "$1\n\n$2",
  );
  const paragraphs = normalizedContent.split(/\r?\n\r?\n+/).filter((p) => p.trim());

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

      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Column Header + Category Switcher */}
        <section className="mb-5 rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-sky-50/70 p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-lg">📚</span>
              <span className="text-base font-black text-slate-900 sm:text-lg">寵物小知識專欄</span>
            </div>
            <Link
              href="/articles"
              className="inline-flex min-h-[40px] items-center rounded-xl bg-white px-3.5 py-1.5 text-xs font-black text-emerald-800 shadow-sm ring-1 ring-emerald-200 transition hover:bg-emerald-50"
            >
              ← 返回小知識
            </Link>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {ARTICLE_CATEGORIES.map((cat) => {
              const isCurrent = cat === article.category;
              const href =
                cat === "全部" ? "/articles" : `/articles?category=${encodeURIComponent(cat)}`;
              return (
                <Link
                  key={cat}
                  href={href}
                  className={[
                    "inline-flex min-h-[40px] items-center rounded-full px-3.5 py-1.5 text-xs font-black transition sm:text-sm",
                    isCurrent
                      ? "bg-emerald-600 text-white shadow-sm"
                      : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100",
                  ].join(" ")}
                >
                  {cat}
                </Link>
              );
            })}
          </div>
        </section>

        <article className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          {article.cover_image_url ? (
            <ArticleZoomableImage
              src={article.cover_image_url}
              alt={article.title}
              variant="cover"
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
                    <ArticleZoomableImage
                      key={idx}
                      src={imgBlock.url}
                      alt={caption || article.title}
                      caption={caption}
                    />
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
