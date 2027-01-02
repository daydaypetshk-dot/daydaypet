"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import type { PetArticleRow } from "@/app/api/articles/route";
import ArticleMarkdownPreview, {
  getArticleThumbnailUrl,
} from "@/components/articles/ArticleMarkdownPreview";
import { uploadPetImage } from "@/lib/pets/image-upload";
import { supabaseBrowser } from "@/lib/supabase/browser";

const CATEGORIES = [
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

export default function AdminArticlesClient() {
  const [items, setItems] = useState<PetArticleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [category, setCategory] = useState("日常護理");
  const [summary, setSummary] = useState("");
  const [content, setContent] = useState("");
  const [coverImageUrl, setCoverImageUrl] = useState("");
  const [authorName, setAuthorName] = useState("日日寵編輯部");
  const [isPublished, setIsPublished] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [insertingBodyImg, setInsertingBodyImg] = useState(false);
  const [bodyImgUrlInput, setBodyImgUrlInput] = useState("");
  const [editorMode, setEditorMode] = useState<"edit" | "preview">("edit");
  const contentRef = useRef<HTMLTextAreaElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/articles?all=1", { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        migrationPending?: boolean;
        items?: PetArticleRow[];
      } | null;
      if (res.ok && json?.ok) {
        setMigrationPending(Boolean(json.migrationPending));
        setItems(Array.isArray(json.items) ? json.items : []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setSlug("");
    setCategory("日常護理");
    setSummary("");
    setContent("");
    setCoverImageUrl("");
    setAuthorName("日日寵編輯部");
    setIsPublished(true);
  };

  const loadForEdit = (item: PetArticleRow) => {
    setEditingId(item.id);
    setTitle(item.title);
    setSlug(item.slug);
    setCategory(item.category);
    setSummary(item.summary || "");
    setContent(item.content);
    setCoverImageUrl(item.cover_image_url || "");
    setAuthorName(item.author_name || "日日寵編輯部");
    setIsPublished(item.is_published);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleCoverUpload = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadPetImage(supabaseBrowser(), file, { folder: "articles" });
      if (url) setCoverImageUrl(url);
    } finally {
      setUploading(false);
    }
  };

  const insertImageMarkdownAtCursor = (url: string, alt = "圖片說明") => {
    const clean = url.trim();
    if (!clean) return;
    const snippet = `\n\n![${alt}](${clean})\n\n`;
    const el = contentRef.current;
    if (!el) {
      setContent((prev) => `${prev}${snippet}`);
      return;
    }
    const start = el.selectionStart ?? content.length;
    const end = el.selectionEnd ?? content.length;
    setContent((prev) => prev.slice(0, start) + snippet + prev.slice(end));
    window.requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleBodyImageUpload = async (file: File | null) => {
    if (!file) return;
    setInsertingBodyImg(true);
    try {
      const url = await uploadPetImage(supabaseBrowser(), file, { folder: "articles" });
      if (url) {
        insertImageMarkdownAtCursor(url);
        setToast("✅ 已將圖片插入文章正文！");
      }
    } finally {
      setInsertingBodyImg(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setToast("");
    try {
      const res = await fetch("/api/articles", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          title,
          slug,
          category,
          summary,
          content,
          cover_image_url: coverImageUrl,
          author_name: authorName,
          is_published: isPublished,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "儲存失敗");
      setToast(editingId ? "✅ 已更新文章！" : "✅ 已新增並發佈文章！");
      resetForm();
      void reload();
    } catch (err) {
      setToast(`❌ ${err instanceof Error ? err.message : "儲存失敗"}`);
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (item: PetArticleRow, nextPub: boolean) => {
    const res = await fetch("/api/articles", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: item.id,
        togglePublishOnly: true,
        is_published: nextPub,
      }),
    });
    if (res.ok) {
      setToast(nextPub ? `✅ 已批核並公開發佈「${item.title}」` : `📝 已轉回草稿「${item.title}」`);
      void reload();
    }
  };

  const handleDelete = async (item: PetArticleRow) => {
    const res = await fetch(`/api/articles?id=${encodeURIComponent(item.id)}`, { method: "DELETE" });
    if (res.ok) {
      setToast(`🗑️ 已刪除「${item.title}」`);
      void reload();
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900">📚 「寵物小知識」專欄文章管理</h1>
          <p className="mt-1 text-xs font-semibold text-slate-500">
            後台新增、編輯及發佈寵物小知識文章，發佈後即時顯示於前台 `/articles` 專欄列表與文章頁。
          </p>
        </div>
        <Link
          href="/articles"
          target="_blank"
          className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-black text-white hover:bg-emerald-700"
        >
          👀 預覽前台專欄 ↗
        </Link>
      </div>

      {migrationPending ? (
        <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs font-bold text-amber-900">
          請先喺 Supabase SQL Editor 執行 `supabase/migrations/057_pet_articles.sql`。
        </div>
      ) : null}

      {toast ? (
        <div className="mt-4 rounded-2xl bg-slate-900 px-4 py-3 text-xs font-black text-white">{toast}</div>
      ) : null}

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="text-sm font-black text-slate-900">
            {editingId ? "✏️ 編輯文章" : "＋ 新增寵物小知識文章"}
          </div>
          {editingId ? (
            <button
              type="button"
              onClick={resetForm}
              className="rounded-xl bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600"
            >
              取消編輯
            </button>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-black text-slate-700">文章標題 *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：貓咪唔飲水點算？5 招提升每日飲水量"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
            />
          </div>
          <div>
            <label className="block text-xs font-black text-slate-700">分類</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-black text-slate-700">網址 Slug（留空自動生成）</label>
            <input
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="cat-drinking-water-tips"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-black text-slate-700">作者名稱</label>
            <input
              value={authorName}
              onChange={(e) => setAuthorName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <label className="cursor-pointer rounded-xl bg-slate-100 px-3 py-2 text-xs font-black text-slate-700 hover:bg-slate-200">
              {uploading ? "上載封面中…" : "📷 上載封面相片"}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleCoverUpload(e.target.files?.[0] ?? null)}
              />
            </label>
            <input
              type="url"
              value={coverImageUrl}
              onChange={(e) => setCoverImageUrl(e.target.value)}
              placeholder="或貼上封面圖片網址 https://..."
              className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
            />
          </div>
          {coverImageUrl ? (
            <img
              src={coverImageUrl}
              alt="封面預覽"
              className="h-32 w-56 rounded-xl border border-slate-200 object-cover"
            />
          ) : null}
        </div>

        <div>
          <label className="block text-xs font-black text-slate-700">文章摘要（顯示於列表卡片）</label>
          <input
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="簡短一兩句介紹文章重點（留空會自動擷取開頭）"
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
          />
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="block text-xs font-black text-slate-700">文章正文 *（空一行自動分段）</label>
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setEditorMode("edit")}
                className={[
                  "rounded-lg px-3 py-1 text-xs font-black transition",
                  editorMode === "edit"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900",
                ].join(" ")}
              >
                ✏️ 編輯內文
              </button>
              <button
                type="button"
                onClick={() => setEditorMode("preview")}
                className={[
                  "rounded-lg px-3 py-1 text-xs font-black transition",
                  editorMode === "preview"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900",
                ].join(" ")}
              >
                👁️ 預覽（含圖片）
              </button>
            </div>
          </div>

          {editorMode === "edit" ? (
            <>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2">
                <label className="inline-flex cursor-pointer items-center rounded-xl bg-white px-3 py-1.5 text-xs font-black text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-50">
                  {insertingBodyImg ? "上載圖片中…" : "🖼️ 上載並插入正文圖片"}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      void handleBodyImageUpload(e.target.files?.[0] ?? null);
                      e.target.value = "";
                    }}
                  />
                </label>
                <input
                  type="url"
                  value={bodyImgUrlInput}
                  onChange={(e) => setBodyImgUrlInput(e.target.value)}
                  placeholder="或貼上圖片網址 https://..."
                  className="min-w-[160px] flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!bodyImgUrlInput.trim()) return;
                    insertImageMarkdownAtCursor(bodyImgUrlInput);
                    setBodyImgUrlInput("");
                  }}
                  className="rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-black text-white hover:bg-slate-900"
                >
                  ＋ 插入圖片
                </button>
              </div>
              <textarea
                ref={contentRef}
                required
                rows={10}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="輸入完整文章內容…（點擊上方按鈕即可喺游標位置插入圖片）"
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-medium leading-relaxed"
              />
            </>
          ) : (
            <div className="mt-2">
              <ArticleMarkdownPreview
                title={title}
                category={category}
                authorName={authorName}
                summary={summary}
                coverImageUrl={coverImageUrl}
                content={content}
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
            <input
              type="checkbox"
              checked={isPublished}
              onChange={(e) => setIsPublished(e.target.checked)}
              className="h-4 w-4 rounded accent-emerald-600"
            />
            立即公開發佈至前台（取消勾選則存為草稿）
          </label>
          <button
            type="submit"
            disabled={saving || uploading}
            className="rounded-2xl bg-slate-900 px-6 py-2.5 text-xs font-black text-white shadow-sm hover:bg-slate-800 disabled:opacity-60"
          >
            {saving ? "儲存中…" : editingId ? "💾 儲存修改" : "🚀 發佈文章"}
          </button>
        </div>
      </form>

      <div className="mt-6 space-y-3">
        <div className="text-sm font-black text-slate-900">所有文章（{items.length}）</div>
        {loading ? (
          <div className="rounded-2xl bg-white p-6 text-center text-xs font-semibold text-slate-500 ring-1 ring-slate-200">
            載入中…
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs font-semibold text-slate-500">
            尚未有任何文章，喺上面填好就可以即刻發佈第一篇寵物小知識！
          </div>
        ) : (
          items.map((item) => {
            const thumbUrl = getArticleThumbnailUrl(item.cover_image_url, item.content);
            return (
              <div
                key={item.id}
                className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:flex-row md:items-center md:justify-between"
              >
                <div className="flex w-full min-w-0 flex-col gap-3 sm:flex-row sm:items-center md:flex-1">
                  {thumbUrl ? (
                    <img
                      src={thumbUrl}
                      alt={item.title}
                      className="h-40 w-full shrink-0 rounded-xl border border-slate-200 object-cover sm:h-14 sm:w-20"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex h-24 w-full shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs font-bold text-slate-400 sm:h-14 sm:w-20 sm:text-[11px]">
                      無圖
                    </div>
                  )}
                  <div className="w-full min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                      <span className="shrink-0 whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-black text-emerald-800">
                        {item.category}
                      </span>
                      <span
                        className={[
                          "shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-black",
                          item.is_published ? "bg-sky-100 text-sky-800" : "bg-amber-100 text-amber-900",
                        ].join(" ")}
                      >
                        {item.is_published ? "已公開" : "待審批草稿"}
                      </span>
                    </div>
                    <div className="mt-1.5 w-full break-words text-sm font-black leading-snug text-slate-900">
                      {item.title}
                    </div>
                    <div className="mt-1 w-full truncate text-[11px] font-semibold text-slate-500">
                      /articles/{item.slug} · {String(item.published_at || item.created_at || "").slice(0, 10)}
                    </div>
                  </div>
                </div>
                <div className="grid w-full grid-cols-2 gap-2 border-t border-slate-100 pt-3 sm:flex sm:w-auto sm:shrink-0 sm:flex-wrap sm:items-center sm:border-t-0 sm:pt-0">
                  <button
                    type="button"
                    onClick={() => {
                      loadForEdit(item);
                      setEditorMode("preview");
                    }}
                    className="min-h-[40px] whitespace-nowrap rounded-xl bg-emerald-50 px-3 py-1.5 text-center text-xs font-black text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100 sm:min-h-0"
                  >
                    👁️ 預覽
                  </button>
                  {!item.is_published ? (
                    <button
                      type="button"
                      onClick={() => void handleTogglePublish(item, true)}
                      className="min-h-[40px] whitespace-nowrap rounded-xl bg-emerald-600 px-3 py-1.5 text-center text-xs font-black text-white shadow-sm hover:bg-emerald-700 sm:min-h-0"
                    >
                      ✅ 批准發佈
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleTogglePublish(item, false)}
                      className="min-h-[40px] whitespace-nowrap rounded-xl bg-amber-50 px-3 py-1.5 text-center text-xs font-black text-amber-800 hover:bg-amber-100 sm:min-h-0"
                    >
                      轉為草稿
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      loadForEdit(item);
                      setEditorMode("edit");
                    }}
                    className="min-h-[40px] whitespace-nowrap rounded-xl bg-slate-100 px-3 py-1.5 text-center text-xs font-black text-slate-700 hover:bg-slate-200 sm:min-h-0"
                  >
                    ✏️ 編輯
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(item)}
                    className="min-h-[40px] whitespace-nowrap rounded-xl bg-red-50 px-3 py-1.5 text-center text-xs font-black text-red-700 hover:bg-red-100 sm:min-h-0"
                  >
                    🗑️ 刪除
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
