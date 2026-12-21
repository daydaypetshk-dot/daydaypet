"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import type { AdoptionRow } from "@/app/api/adoptions/route";
import type { AdoptionAgencyRecord } from "@/app/api/adopt/agency/route";
import UnifiedAuthPanel from "@/components/auth/UnifiedAuthPanel";
import { SiteFooter } from "@/components/SiteFooterNotice";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";
import { DISTRICTS_HK } from "@/lib/pets/district";
import { uploadPetImage } from "@/lib/pets/image-upload";
import { supabaseBrowser } from "@/lib/supabase/browser";

const EMPTY_FORM = {
  pet_name: "",
  species: "cat" as AdoptionRow["species"],
  breed: "",
  gender: "unknown" as AdoptionRow["gender"],
  age_text: "",
  district: "全港",
  organization_name: "",
  external_apply_url: "",
  contact_info: "",
  story: "",
  image_url: "",
  neutered: false,
  vaccinated: false,
  microchipped: false,
};

export default function AgencyPortalClient() {
  const [listings, setListings] = useState<AdoptionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [agencyStatus, setAgencyStatus] = useState<"none" | "pending" | "approved" | "rejected">("none");
  const [agency, setAgency] = useState<AdoptionAgencyRecord | null>(null);
  const [busyId, setBusyId] = useState("");
  const [toast, setToast] = useState("");

  // Agency application form
  const [applyOrgName, setApplyOrgName] = useState("");
  const [applyContactName, setApplyContactName] = useState("");
  const [applyContactPhone, setApplyContactPhone] = useState("");
  const [applyWebsite, setApplyWebsite] = useState("");
  const [applyNote, setApplyNote] = useState("");
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState("");

  // Direct create / edit modal (always blank on new create!)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [savingForm, setSavingForm] = useState(false);
  const [formError, setFormError] = useState("");

  const getAuthHeaders = useCallback(async () => {
    const h: Record<string, string> = {};
    try {
      const { data } = await supabaseBrowser().auth.getSession();
      if (data?.session?.access_token) h.Authorization = `Bearer ${data.session.access_token}`;
    } catch {}
    return h;
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const statusRes = await fetch("/api/adopt/agency", {
        cache: "no-store",
        credentials: "include",
        headers,
      });
      if (statusRes.status === 401) {
        setAuthed(false);
        setListings([]);
        return;
      }
      const statusJson = (await statusRes.json().catch(() => null)) as {
        ok?: boolean;
        isAdmin?: boolean;
        agencyStatus?: "none" | "pending" | "approved" | "rejected";
        agency?: AdoptionAgencyRecord | null;
      } | null;
      setAuthed(true);
      const adminFlag = Boolean(statusJson?.isAdmin);
      const st = statusJson?.agencyStatus ?? "none";
      setIsAdmin(adminFlag);
      setAgencyStatus(st);
      setAgency(statusJson?.agency ?? null);

      if (adminFlag || st === "approved") {
        const res = await fetch("/api/adoptions?mine=1", {
          cache: "no-store",
          credentials: "include",
          headers,
        });
        const json = (await res.json().catch(() => null)) as { ok?: boolean; items?: AdoptionRow[] } | null;
        if (res.ok && json?.ok) {
          setListings(Array.isArray(json.items) ? json.items : []);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const handleApplyAgency = async (e: React.FormEvent) => {
    e.preventDefault();
    if (applying) return;
    setApplying(true);
    setApplyError("");
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/adopt/agency", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          org_name: applyOrgName,
          contact_name: applyContactName,
          contact_phone: applyContactPhone,
          website_url: applyWebsite,
          note: applyNote,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "提交申請失敗");
      setToast("✅ 已提交領養機構申請，管理員核實後會以電郵通知你開通工作台！");
      await reload();
    } catch (err) {
      setApplyError(err instanceof Error ? err.message : "提交失敗");
    } finally {
      setApplying(false);
    }
  };

  const openBlankCreate = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      organization_name: agency?.org_name || "",
      contact_info: agency?.contact_phone || "",
      external_apply_url: agency?.website_url || "",
    });
    setFormError("");
    setModalOpen(true);
  };

  const openEditListing = (item: AdoptionRow) => {
    setEditingId(item.id);
    setForm({
      pet_name: item.pet_name || "",
      species: item.species,
      breed: item.breed || "",
      gender: item.gender,
      age_text: item.age_text || "",
      district: item.district || "全港",
      organization_name: item.organization_name || agency?.org_name || "",
      external_apply_url: item.external_apply_url || "",
      contact_info: item.contact_info || "",
      story: item.story || "",
      image_url: item.image_url || "",
      neutered: Boolean(item.neutered),
      vaccinated: Boolean(item.vaccinated),
      microchipped: Boolean(item.microchipped),
    });
    setFormError("");
    setModalOpen(true);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingForm) return;
    setSavingForm(true);
    setFormError("");
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/adoptions", {
        method: editingId ? "PATCH" : "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          source_type: "organization",
          ...form,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "儲存失敗");
      setModalOpen(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      setToast(editingId ? "✅ 已更新待領養毛孩資料！" : "✅ 已提交新待領養毛孩！");
      await reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "儲存失敗");
    } finally {
      setSavingForm(false);
    }
  };

  const handleToggleAdopted = async (item: AdoptionRow) => {
    if (busyId) return;
    setBusyId(item.id);
    setToast("");
    const nextStatus = item.status === "adopted" ? "approved" : "adopted";
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/adoptions", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ id: item.id, status: nextStatus }),
      });
      if (!res.ok) throw new Error("更新狀態失敗");
      setToast(
        nextStatus === "adopted"
          ? `✅ 已將「${item.pet_name}」標記為已獲領養並下架！`
          : `🔄 已重新上架「${item.pet_name}」`,
      );
      await reload();
    } catch (err) {
      setToast(`❌ ${err instanceof Error ? err.message : "更新失敗"}`);
    } finally {
      setBusyId("");
    }
  };

  const canUseWorkbench = isAdmin || agencyStatus === "approved";

  return (
    <div className="min-h-[100svh] bg-slate-50 text-slate-900">
      <UnifiedSiteHeader activeNav="adopt" />

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <section className="rounded-3xl border border-rose-200 bg-gradient-to-br from-rose-50 via-white to-amber-50/70 p-6 shadow-sm">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-3 py-1 text-xs font-black text-rose-800">
            <span>🏛️</span>
            <span>領養機構自主上架工具（需審核認證）</span>
          </div>
          <h1 className="mt-2.5 text-2xl font-black text-slate-900">領養機構工作台</h1>
          <p className="mt-1.5 text-sm font-semibold leading-relaxed text-slate-700">
            為保障市民及毛孩安全，動保／領養機構需先提交申請並經管理員批核，方可使用機構工作台自主上架及編輯待領養毛孩資料。日日寵不收取實名領養申請表，市民會直接聯絡貴機構。
          </p>
          {isAdmin && agencyStatus !== "approved" ? (
            <div className="mt-3 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs font-bold text-sky-900">
              🛡️ 你正以「平台管理員」身份直接檢視工作台；一般會員未經批核無法進入工作台，只會見到機構申請表。
            </div>
          ) : null}
        </section>

        {toast ? (
          <div className="mt-4 rounded-2xl bg-slate-900 px-4 py-3 text-sm font-black text-white">
            {toast}
          </div>
        ) : null}

        {loading ? (
          <div className="mt-6 rounded-3xl bg-white p-10 text-center text-sm font-semibold text-slate-500 ring-1 ring-slate-200">
            載入中…
          </div>
        ) : authed === false ? (
          <div className="mx-auto mt-6 max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-black text-slate-900">請先登入帳號</h2>
            <p className="mt-1 text-xs font-semibold text-slate-600">
              登入後可申請成為認證領養機構，或進入已獲批嘅機構工作台。
            </p>
            <div className="mt-4">
              <UnifiedAuthPanel context="member" onSuccessLogin={() => void reload()} />
            </div>
          </div>
        ) : !canUseWorkbench ? (
          <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            {agencyStatus === "pending" ? (
              <div className="space-y-2 text-center py-6">
                <div className="text-4xl">⏳</div>
                <h2 className="text-xl font-black text-slate-900">領養機構申請審核中</h2>
                <p className="text-sm font-semibold text-slate-600">
                  我們已收到「{agency?.org_name}」嘅認證申請，管理員核實後會以電郵通知你開通工作台。
                </p>
                <Link href="/adopt" className="mt-4 inline-flex min-h-[44px] items-center rounded-2xl bg-slate-900 px-5 py-2.5 text-sm font-black text-white">
                  返回寵物領養牆
                </Link>
              </div>
            ) : (
              <form onSubmit={(e) => void handleApplyAgency(e)} className="space-y-4">
                <div>
                  <h2 className="text-xl font-black text-slate-900">🏛️ 申請成為日日寵認證領養機構</h2>
                  <p className="mt-1 text-sm font-semibold text-slate-600">
                    一般會員未能直接進入機構工作台；如你代表動保機構、註冊慈善團體或獨立義工團隊，請填寫以下資料供管理員批核。
                  </p>
                  {agencyStatus === "rejected" && agency?.admin_note ? (
                    <div className="mt-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-bold text-red-800">
                      上次申請未通過原因：{agency.admin_note}（可補充資料後重新提交）
                    </div>
                  ) : null}
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-xs font-black text-slate-700">機構／義工團隊名稱 *</span>
                    <input required value={applyOrgName} onChange={(e) => setApplyOrgName(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
                  </label>
                  <label className="block">
                    <span className="text-xs font-black text-slate-700">負責人姓名 *</span>
                    <input required value={applyContactName} onChange={(e) => setApplyContactName(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
                  </label>
                  <label className="block">
                    <span className="text-xs font-black text-slate-700">聯絡電話 / WhatsApp *</span>
                    <input required value={applyContactPhone} onChange={(e) => setApplyContactPhone(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
                  </label>
                  <label className="block">
                    <span className="text-xs font-black text-slate-700">機構官網 / IG / FB 專頁（選填）</span>
                    <input value={applyWebsite} onChange={(e) => setApplyWebsite(e.target.value)} placeholder="https://..." className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
                  </label>
                </div>
                <label className="block">
                  <span className="text-xs font-black text-slate-700">機構簡介及證明說明</span>
                  <textarea rows={3} value={applyNote} onChange={(e) => setApplyNote(e.target.value)} placeholder="例如：註冊慈善編號、過往領養紀錄或專頁連結…" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
                </label>
                {applyError ? <div className="rounded-xl bg-red-50 p-3 text-xs font-bold text-red-700">{applyError}</div> : null}
                <button type="submit" disabled={applying} className="min-h-[44px] rounded-2xl bg-rose-600 px-6 py-2.5 text-sm font-black text-white hover:bg-rose-700 disabled:opacity-60">
                  {applying ? "提交中…" : "提交領養機構認證申請"}
                </button>
              </form>
            )}
          </section>
        ) : (
          <section className="mt-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-black text-slate-900">
                🐾 已上架待領養動物（{listings.length}）
              </h2>
              <button
                type="button"
                onClick={openBlankCreate}
                className="inline-flex min-h-[44px] items-center rounded-2xl bg-orange-500 px-5 py-2.5 text-sm font-black text-white shadow-sm hover:bg-orange-600"
              >
                ＋ 上架新待領養毛孩
              </button>
            </div>

            {listings.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-sm">
                <div className="text-4xl">🐾</div>
                <div className="mt-2 text-base font-black text-slate-900">尚未上架任何待領養動物</div>
                <p className="mt-1 text-sm font-medium text-slate-600">
                  點選右上角「＋ 上架新待領養毛孩」即可直接填表發佈（預設動保機構模式）。
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {listings.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
                  >
                    <div className="flex items-start gap-3.5">
                      {item.image_url ? (
                        <img
                          src={item.image_url}
                          alt={item.pet_name}
                          className="h-20 w-20 shrink-0 rounded-2xl object-cover ring-1 ring-slate-200"
                        />
                      ) : (
                        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-2xl">
                          🐾
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-black text-slate-900">{item.pet_name}</span>
                          <span
                            className={[
                              "rounded-full px-2.5 py-0.5 text-xs font-black",
                              item.status === "adopted"
                                ? "bg-slate-200 text-slate-700"
                                : item.status === "approved"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-amber-100 text-amber-800",
                            ].join(" ")}
                          >
                            {item.status === "adopted"
                              ? "已獲領養（已下架）"
                              : item.status === "approved"
                                ? "已上架公開"
                                : "審核中"}
                          </span>
                        </div>
                        <div className="mt-1 text-xs font-semibold text-slate-600">
                          {item.organization_name || "機構"} · {item.district || "香港"}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        onClick={() => openEditListing(item)}
                        className="min-h-[44px] rounded-2xl bg-slate-100 px-4 py-2 text-xs font-black text-slate-800 hover:bg-slate-200"
                      >
                        ✏️ 編輯資料
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleToggleAdopted(item)}
                        className={[
                          "min-h-[44px] flex-1 rounded-2xl px-4 py-2 text-xs font-black transition disabled:opacity-60",
                          item.status === "adopted"
                            ? "bg-slate-100 text-slate-700 hover:bg-slate-200"
                            : "bg-emerald-600 text-white hover:bg-emerald-700",
                        ].join(" ")}
                      >
                        {item.status === "adopted"
                          ? "🔄 重新上架"
                          : "✅ 標記已獲領養（即時下架）"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Direct Blank Create / Edit Modal */}
      {modalOpen ? (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => setModalOpen(false)}
        >
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-black text-slate-900">
                  {editingId ? "✏️ 編輯待領養毛孩資料" : "➕ 機構上架新待領養毛孩"}
                </h3>
                <p className="mt-0.5 text-xs font-semibold text-slate-500">
                  預設為「🏛️ 動保機構發佈」模式，唔會預填舊帖資料。
                </p>
              </div>
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-black text-slate-600">✕</button>
            </div>

            <form onSubmit={(e) => void handleSaveForm(e)} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="text-xs font-black text-slate-700">毛孩名字 *</span>
                  <input required value={form.pet_name} onChange={(e) => setForm((f) => ({ ...f, pet_name: e.target.value }))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
                </label>
                <label className="block">
                  <span className="text-xs font-black text-slate-700">動物類別 *</span>
                  <select value={form.species} onChange={(e) => setForm((f) => ({ ...f, species: e.target.value as AdoptionRow["species"] }))} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold">
                    <option value="cat">🐱 貓咪</option>
                    <option value="dog">🐶 狗狗</option>
                    <option value="rabbit">🐰 兔仔</option>
                    <option value="bird">🦜 雀鳥</option>
                    <option value="other">🐾 其他寵物</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-black text-slate-700">品種</span>
                  <input value={form.breed} onChange={(e) => setForm((f) => ({ ...f, breed: e.target.value }))} placeholder="如：唐貓、唐狗" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
                </label>
                <label className="block">
                  <span className="text-xs font-black text-slate-700">年齡</span>
                  <input value={form.age_text} onChange={(e) => setForm((f) => ({ ...f, age_text: e.target.value }))} placeholder="如：約 1 歲" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
                </label>
                <label className="block">
                  <span className="text-xs font-black text-slate-700">地區</span>
                  <select value={form.district} onChange={(e) => setForm((f) => ({ ...f, district: e.target.value }))} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold">
                    <option value="全港">全港</option>
                    {DISTRICTS_HK.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-black text-slate-700">機構名稱 *</span>
                  <input required value={form.organization_name} onChange={(e) => setForm((f) => ({ ...f, organization_name: e.target.value }))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="text-xs font-black text-slate-700">機構聯絡方式（WhatsApp／IG）</span>
                  <input value={form.contact_info} onChange={(e) => setForm((f) => ({ ...f, contact_info: e.target.value }))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
                </label>
                <label className="block">
                  <span className="text-xs font-black text-slate-700">機構官方領養頁連結</span>
                  <input value={form.external_apply_url} onChange={(e) => setForm((f) => ({ ...f, external_apply_url: e.target.value }))} placeholder="https://..." className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
                </label>
              </div>
              <label className="block">
                <span className="text-xs font-black text-slate-700">毛孩相片上載</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setUploadingImg(true);
                    try {
                      const url = await uploadPetImage(supabaseBrowser(), f, { folder: "adoptions" });
                      if (url) setForm((prev) => ({ ...prev, image_url: url }));
                    } finally {
                      setUploadingImg(false);
                    }
                  }}
                  className="mt-1 block w-full text-xs font-semibold text-slate-600"
                />
                {uploadingImg ? <span className="text-xs font-bold text-amber-700">上載中…</span> : null}
                {form.image_url ? <img src={form.image_url} alt="預覽" className="mt-2 h-28 w-28 rounded-xl object-cover" /> : null}
              </label>
              <label className="block">
                <span className="text-xs font-black text-slate-700">毛孩性格及領養條件 *</span>
                <textarea required rows={3} value={form.story} onChange={(e) => setForm((f) => ({ ...f, story: e.target.value }))} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold" />
              </label>
              {formError ? <div className="rounded-xl bg-red-50 p-3 text-xs font-bold text-red-700">{formError}</div> : null}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="min-h-[44px] rounded-2xl bg-slate-100 px-4 py-2 text-sm font-black text-slate-700">取消</button>
                <button type="submit" disabled={savingForm || uploadingImg} className="min-h-[44px] rounded-2xl bg-orange-500 px-5 py-2 text-sm font-black text-white hover:bg-orange-600 disabled:opacity-60">
                  {savingForm ? "儲存中…" : editingId ? "💾 儲存修改" : "立即上架"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      <SiteFooter />
    </div>
  );
}
