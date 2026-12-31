"use client";

import ArticleZoomableImage from "@/app/articles/[slug]/ArticleZoomableImage";

/**
 * Extract the first thumbnail image URL for an article:
 * uses cover_image_url first, then falls back to the first image URL inside Markdown content.
 */
export function getArticleThumbnailUrl(
  coverImageUrl?: string | null,
  content?: string | null,
): string | null {
  const cover = String(coverImageUrl || "").trim();
  if (/^https?:\/\//i.test(cover)) return cover;

  const text = String(content || "");
  const mdMatch = text.match(/!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/i);
  if (mdMatch?.[1]) return mdMatch[1].trim();

  const rawImgMatch = text.match(
    /https?:\/\/\S+\.(?:jpg|jpeg|png|webp|gif)(?:\?\S*)?/i,
  );
  if (rawImgMatch?.[0]) return rawImgMatch[0].trim();

  return null;
}

function parseImageBlock(block: string): { alt: string; url: string } | null {
  const trimmed = block.trim();
  const mdMatch = trimmed.match(/^!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)$/);
  if (mdMatch) {
    return { alt: mdMatch[1].trim(), url: mdMatch[2].trim() };
  }
  if (/^https?:\/\/\S+\.(?:jpg|jpeg|png|webp|gif)(?:\?\S*)?$/i.test(trimmed)) {
    return { alt: "", url: trimmed };
  }
  return null;
}

export default function ArticleMarkdownPreview({
  title,
  category,
  authorName,
  summary,
  coverImageUrl,
  content,
}: {
  title: string;
  category: string;
  authorName?: string;
  summary?: string;
  coverImageUrl?: string;
  content: string;
}) {
  const normalizedContent = String(content || "")
    .replace(/([^\n])\n(!\[[^\]]*\]\(https?:\/\/[^\s)]+\))/g, "$1\n\n$2")
    .replace(/(!\[[^\]]*\]\(https?:\/\/[^\s)]+\))\n([^\n])/g, "$1\n\n$2");

  const paragraphs = normalizedContent
    .split(/\r?\n\r?\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <article className="overflow-hidden rounded-3xl border border-emerald-200 bg-white shadow-sm">
      {coverImageUrl?.trim() ? (
        <ArticleZoomableImage
          src={coverImageUrl.trim()}
          alt={title || "文章封面預覽"}
          variant="cover"
        />
      ) : null}

      <div className="p-5 sm:p-8">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className="rounded-full bg-emerald-100 px-3 py-1 text-emerald-800">
            {category || "未分類"}
          </span>
          <span className="text-slate-500">✍️ {authorName || "日日寵編輯部"}</span>
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-black text-amber-900">
            👁️ 預覽模式（與前台文章頁一致）
          </span>
        </div>

        <h1 className="mt-4 text-2xl font-black leading-tight text-slate-900 sm:text-3xl">
          {title.trim() || "（未填寫文章標題）"}
        </h1>

        {summary?.trim() ? (
          <p className="mt-4 rounded-2xl bg-emerald-50/70 p-4 text-base font-semibold leading-relaxed text-emerald-950">
            {summary.trim()}
          </p>
        ) : null}

        <div className="mt-6 space-y-5 text-base font-medium leading-loose text-slate-800">
          {paragraphs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
              尚未輸入文章內文。
            </div>
          ) : (
            paragraphs.map((para, idx) => {
              const imgBlock = parseImageBlock(para);
              if (imgBlock) {
                const caption =
                  imgBlock.alt && imgBlock.alt !== "圖片說明" ? imgBlock.alt : "";
                return (
                  <ArticleZoomableImage
                    key={idx}
                    src={imgBlock.url}
                    alt={caption || title || "正文圖片"}
                    caption={caption}
                  />
                );
              }
              return (
                <p key={idx} className="whitespace-pre-line">
                  {para}
                </p>
              );
            })
          )}
        </div>
      </div>
    </article>
  );
}
