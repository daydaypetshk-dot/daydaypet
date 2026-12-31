"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import type { PetArticleRow } from "@/app/api/articles/route";
import ArticleMarkdownPreview, {
  getArticleThumbnailUrl,
} from "@/components/articles/ArticleMarkdownPreview";
import { SiteFooter } from "@/components/SiteFooterNotice";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";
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

export default function ContributeArticleClient() {
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);

  const [items, setItems] = useState<PetArticleRow[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("日常護理");
  const [summary, setSummary] = useState("");
  const [content, setContent] = useState("");
  const [coverImageUrl, setCoverImageUrl] = useState("");
  const [authorName, setAuthorName] = useState("日日寵編輯部");
  const [uploading, setUploading] = useState(false);
  const [insertingBodyImg, setInsertingBodyImg] = useState(false);
  const [bodyImgUrlInput, setBodyImgUrlInput] = useState("");
  const [editorMode, setEditorMode] = useState<"edit" | "preview">("edit");
  const contentRef = useRef<HTMLTextAreaElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");

  const loadArticles = useCallback(async () => {
    setLoadingList(true);
    setPermissionDenied(false);
    try {
      const res = await fetch("/api/articles?all=1", { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        setPermissionDenied(true);
        setItems([]);
        return;
      }
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        items?: PetArticleRow[];
      } | null;
      if (res.ok && json?.ok) {
        setItems(Array.isArray(json.items) ? json.items : []);
      }
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const supabase = supabaseBrowser();
    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (!active) return;
        const email = data.user?.email ?? null;
        setUserEmail(email);
        if (email) void loadArticles();
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadArticles]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loggingIn) return;
    setLoggingIn(true);
    setLoginError("");
    try {
      const supabase = supabaseBrowser();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: loginEmail.trim(),
        password: loginPassword,
      });
      if (error || !data.user) {
        setLoginError("電郵或密碼不正確，請重試。");
        return;
      }
      setUserEmail(data.user.email ?? loginEmail.trim());
      setLoginPassword("");
      await loadArticles();
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    const supabase = supabaseBrowser();
    await supabase.auth.signOut();
    setUserEmail(null);
    setItems([]);
    setPermissionDenied(false);
    resetForm();
  };

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setCategory("日常護理");
    setSummary("");
    setContent("");
    setCoverImageUrl("");
    setAuthorName("日日寵編輯部");
  };

  const loadDraftForEdit = (item: PetArticleRow) => {
    if (item.is_published) return;
    setEditingId(item.id);
    setTitle(item.title);
    setCategory(CATEGORIES.includes(item.category) ? item.category : "日常護理");
    setSummary(item.summary || "");
    setContent(item.content);
    setCoverImageUrl(item.cover_image_url || "");
    setAuthorName(item.author_name || "日日寵編輯部");
    setToast("");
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
          category,
          summary,
          content,
          cover_image_url: coverImageUrl,
          author_name: authorName,
          is_published: false,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "提交草稿失敗");
      setToast(
        editingId
          ? "✅ 已更新草稿，等待管理員審批發佈。"
          : "✅ 草稿已提交！管理員會於後台審批並公開發佈。",
      );
      resetForm();
      void loadArticles();
    } catch (err) {
      setToast(`❌ ${err instanceof Error ? err.message : "提交草稿失敗"}`);
    } finally {
      setSaving(false);
    }
  };

  const drafts = items.filter((i) => !i.is_published);
  const published = items.filter((i) => i.is_published);

  return (
    <div className="min-h-[100svh] bg-slate-50 text-slate-900">
      <UnifiedSiteHeader activeNav="articles" />

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <section className="rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-sky-50/70 p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-black text-emerald-800">
                <span>✍️</span>
                <span>寵物小知識 · 撰稿員專用提交頁</span>
              </div>
              <h1 className="mt-2.5 text-2xl font-black text-slate-900">
                提交「寵物小知識」文章草稿
              </h1>
              <p className="mt-1 text-sm font-medium text-slate-600">
                本專區只供提交及修改未公開文章草稿，所有文章均由管理員審批後先會公開上架。
              </p>
            </div>
            {userEmail ? (
              <div className="flex items-center gap-2">
                <span className="rounded-xl bg-white px-3 py-2 text-xs font-bold text-slate-700 ring-1 ring-slate-200">
                  {userEmail}
                </span>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="min-h-[44px] rounded-xl bg-slate-200 px-3.5 py-2 text-xs font-black text-slate-800 hover:bg-slate-300"
                >
                  登出
                </button>
              </div>
            ) : null}
          </div>
        </section>

        {authLoading ? (
          <div className="mt-6 rounded-3xl bg-white p-8 text-center text-sm font-semibold text-slate-500 shadow-sm ring-1 ring-slate-200">
            檢查登入狀態中…
          </div>
        ) : !userEmail ? (
          <form
            onSubmit={(e) => void handleLogin(e)}
            className="mx-auto mt-6 max-w-md space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            <h2 className="text-lg font-black text-slate-900">撰稿員帳戶登入</h2>
            {loginError ? (
              <div className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-bold text-red-700">
                {loginError}
              </div>
            ) : null}
            <div>
              <label className="block text-sm font-black text-slate-700">專用電郵</label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="cc-editor@daydaypethk.com"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base font-medium"
              />
            </div>
            <div>
              <label className="block text-sm font-black text-slate-700">密碼</label>
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base font-medium"
              />
            </div>
            <button
              type="submit"
              disabled={loggingIn}
              className="min-h-[44px] w-full rounded-2xl bg-emerald-600 px-4 py-2.5 text-base font-black text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
            >
              {loggingIn ? "登入中…" : "登入撰稿專區"}
            </button>
          </form>
        ) : permissionDenied ? (
          <div className="mt-6 rounded-3xl border border-amber-200 bg-amber-50 p-6 text-center shadow-sm">
            <h2 className="text-lg font-black text-amber-900">此帳戶沒有專欄撰稿權限</h2>
            <p className="mt-1 text-sm font-medium text-amber-800">
              請登出並使用獲授權嘅專欄撰稿員專用帳戶登入。
            </p>
          </div>
        ) : (
          <>
            {toast ? (
              <div className="mt-5 rounded-2xl bg-slate-900 px-4 py-3 text-sm font-black text-white">
                {toast}
              </div>
            ) : null}

            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="mt-5 space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-black text-slate-900">
                  {editingId ? "✏️ 修改未公開草稿" : "＋ 新增文章草稿"}
                </h2>
                {editingId ? (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="min-h-[44px] rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-black text-slate-700 hover:bg-slate-200"
                  >
                    取消修改
                  </button>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-black text-slate-700">文章標題 *</label>
                  <input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="輸入簡明中性標題"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base font-medium"
                  />
                </div>
                <div>
                  <label className="block text-sm font-black text-slate-700">分類 *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base font-medium"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-sm font-black text-slate-700">封面圖片</label>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex min-h-[44px] cursor-pointer items-center rounded-xl bg-slate-100 px-4 py-2 text-sm font-black text-slate-700 hover:bg-slate-200">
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
                    className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-base font-medium"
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
                <label className="block text-sm font-black text-slate-700">
                  文章摘要（選填，留空會自動擷取開頭）
                </label>
                <input
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="簡短一兩句介紹文章內容"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base font-medium"
                />
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-sm font-black text-slate-700">
                    文章內文 *（空一行自動分段；請保持客觀中性、唔寫無來源百分比）
                  </label>
                  <div className="inline-flex rounded-xl bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => setEditorMode("edit")}
                      className={[
                        "rounded-lg px-3 py-1.5 text-xs font-black transition",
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
                        "rounded-lg px-3 py-1.5 text-xs font-black transition",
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
                    <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                      <label className="inline-flex min-h-[40px] cursor-pointer items-center rounded-xl bg-white px-3.5 py-1.5 text-xs font-black text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-50">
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
                        className="min-h-[40px] min-w-[180px] flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!bodyImgUrlInput.trim()) return;
                          insertImageMarkdownAtCursor(bodyImgUrlInput);
                          setBodyImgUrlInput("");
                        }}
                        className="min-h-[40px] rounded-xl bg-slate-800 px-3.5 py-1.5 text-xs font-black text-white hover:bg-slate-900"
                      >
                        ＋ 插入圖片
                      </button>
                    </div>
                    <textarea
                      ref={contentRef}
                      required
                      rows={12}
                      value={content}
                      onChange={(e) => setContent(e.target.value)}
                      placeholder="輸入完整文章內容…（點擊上方「上載並插入正文圖片」即可喺游標位置加圖）"
                      className="mt-2 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base font-medium leading-relaxed"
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

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <span className="text-xs font-bold text-slate-500">
                  🔒 提交後只會存為「草稿（待審批）」，經管理員審核後先會公開。
                </span>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="min-h-[44px] rounded-2xl bg-emerald-600 px-6 py-2.5 text-base font-black text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                >
                  {saving ? "提交中…" : editingId ? "💾 儲存草稿修改" : "📝 提交草稿等待審批"}
                </button>
              </div>
            </form>

            {/* Drafts list */}
            <section className="mt-7 space-y-3">
              <h2 className="text-base font-black text-slate-900">
                待審批草稿（{drafts.length}）
              </h2>
              {loadingList ? (
                <div className="rounded-2xl bg-white p-6 text-center text-sm font-semibold text-slate-500 ring-1 ring-slate-200">
                  載入中…
                </div>
              ) : drafts.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm font-semibold text-slate-500">
                  暫時未有待審批草稿。
                </div>
              ) : (
                drafts.map((item) => {
                  const thumbUrl = getArticleThumbnailUrl(item.cover_image_url, item.content);
                  return (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-white p-4 shadow-sm"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        {thumbUrl ? (
                          <img
                            src={thumbUrl}
                            alt={item.title}
                            className="h-14 w-20 shrink-0 rounded-xl border border-slate-200 object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <div className="flex h-14 w-20 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs font-bold text-slate-400">
                            無圖
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-black text-amber-900">
                              待審批草稿
                            </span>
                            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-black text-emerald-800">
                              {item.category}
                            </span>
                            <span className="text-base font-black text-slate-900">{item.title}</span>
                          </div>
                          <div className="mt-1 text-xs font-medium text-slate-500">
                            建立日期：{String(item.created_at || "").slice(0, 10)}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            loadDraftForEdit(item);
                            setEditorMode("preview");
                          }}
                          className="min-h-[44px] rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-black text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100"
                        >
                          👁️ 預覽
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            loadDraftForEdit(item);
                            setEditorMode("edit");
                          }}
                          className="min-h-[44px] rounded-xl bg-slate-100 px-4 py-2 text-xs font-black text-slate-700 hover:bg-slate-200"
                        >
                          ✏️ 繼續修改草稿
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </section>

            {/* Published articles (read-only reference) */}
            {published.length > 0 ? (
              <section className="mt-7 space-y-2.5">
                <h2 className="text-base font-black text-slate-900">
                  已批核公開文章（{published.length} · 唯讀）
                </h2>
                {published.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/80 p-4"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-black text-sky-800">
                        已公開
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                        {item.category}
                      </span>
                      <span className="text-sm font-black text-slate-800">{item.title}</span>
                    </div>
                    <Link
                      href={`/articles/${encodeURIComponent(item.slug)}`}
                      target="_blank"
                      className="text-xs font-black text-emerald-700 hover:underline"
                    >
                      查看公開頁 ↗
                    </Link>
                  </div>
                ))}
              </section>
            ) : null}
          </>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
