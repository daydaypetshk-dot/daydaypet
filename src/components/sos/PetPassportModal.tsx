"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { PetPassportRow } from "@/app/api/pet-passports/route";
import PetPassportCard from "@/components/passport/PetPassportCard";
import { uploadPetImage } from "@/lib/pets/image-upload";
import { supabaseBrowser } from "@/lib/supabase/browser";

export type PassportSosDraft = {
  pet_name: string;
  pet_type: "cat" | "dog" | "bird" | "other";
  breed: string;
  features: string;
  image_url: string;
};

type Props = {
  open: boolean;
  onClose: () => void;
  onImportToSos: (draft: PassportSosDraft) => void;
};

const SPECIES_INFO: Record<PetPassportRow["pet_type"], { icon: string; label: string }> = {
  cat: { icon: "🐱", label: "貓咪" },
  dog: { icon: "🐶", label: "狗狗" },
  bird: { icon: "🦜", label: "鸚鵡 / 雀鳥" },
  other: { icon: "🐾", label: "其他寵物" },
};

function getDaysUntil(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const target = new Date(`${dateStr}T00:00:00`).getTime();
  if (!Number.isFinite(target)) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target - today.getTime()) / (24 * 60 * 60 * 1000));
}

function getNextAnnualMilestone(dateStr: string | null | undefined): {
  daysUntil: number;
  yearsTurning: number;
  nextDateCompact: string;
} | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  let targetYear = today.getFullYear();
  let nextDate = new Date(targetYear, m - 1, d);
  if (nextDate.getTime() < today.getTime()) {
    targetYear += 1;
    nextDate = new Date(targetYear, m - 1, d);
  }
  const daysUntil = Math.round((nextDate.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
  const yearsTurning = Math.max(1, targetYear - y);
  const mm = String(m).padStart(2, "0");
  const dd = String(d).padStart(2, "0");
  return {
    daysUntil,
    yearsTurning,
    nextDateCompact: `${targetYear}${mm}${dd}`,
  };
}

function downloadAnniversaryIcs(params: {
  petName: string;
  kind: "birthday" | "adoption";
  dateCompact: string;
}) {
  const title =
    params.kind === "birthday"
      ? `🎂 ${params.petName} 生日快樂！｜日日寵提醒`
      : `🏡 ${params.petName} 領養紀念日！｜日日寵提醒`;
  const desc =
    params.kind === "birthday"
      ? `今日係毛孩「${params.petName}」嘅生日，記得準備小零食慶祝同影張靚相留念！`
      : `今日係「${params.petName}」嘅領養紀念日（Gotcha Day），感謝你俾毛孩一個溫暖嘅家！`;
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//DayDayPet//PetAnniversary//ZH",
    "BEGIN:VEVENT",
    `DTSTART;VALUE=DATE:${params.dateCompact}`,
    "RRULE:FREQ=YEARLY",
    `SUMMARY:${title}`,
    `DESCRIPTION:${desc}`,
    "BEGIN:VALARM",
    "TRIGGER:-P1D",
    "ACTION:DISPLAY",
    `DESCRIPTION:${title}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${params.petName}-${params.kind}-reminder.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function maskIdTag(raw: string) {
  const clean = raw.trim();
  if (clean.length <= 4) return "••••";
  return `${"•".repeat(Math.min(8, clean.length - 3))}${clean.slice(-3)}`;
}

export default function PetPassportModal({ open, onClose, onImportToSos }: Props) {
  const [items, setItems] = useState<PetPassportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState("");

  // Add / Edit form state
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [petName, setPetName] = useState("");
  const [petType, setPetType] = useState<PetPassportRow["pet_type"]>("cat");
  const [breed, setBreed] = useState("");
  const [gender, setGender] = useState<PetPassportRow["gender"]>("unknown");
  const [birthday, setBirthday] = useState("");
  const [adoptionDate, setAdoptionDate] = useState("");
  const [idTagNumber, setIdTagNumber] = useState("");
  const [features, setFeatures] = useState("");
  const [nextVaccineDate, setNextVaccineDate] = useState("");
  const [nextDewormDate, setNextDewormDate] = useState("");
  const [medicalNote, setMedicalNote] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fetch("/api/pet-passports", { cache: "no-store" });
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          migrationPending?: boolean;
          items?: PetPassportRow[];
          error?: string;
        } | null;
        if (cancelled) return;
        if (!res.ok || !json?.ok) throw new Error(json?.error || "讀取毛孩護照失敗");
        setErrorMsg(null);
        setMigrationPending(Boolean(json.migrationPending));
        setItems(Array.isArray(json.items) ? json.items : []);
      } catch (err) {
        if (!cancelled) setErrorMsg(err instanceof Error ? err.message : "讀取失敗");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [open, reloadNonce]);

  if (!open) return null;

  const openCreateForm = () => {
    setEditingId(null);
    setPetName("");
    setPetType("cat");
    setBreed("");
    setGender("unknown");
    setBirthday("");
    setAdoptionDate("");
    setIdTagNumber("");
    setFeatures("");
    setNextVaccineDate("");
    setNextDewormDate("");
    setMedicalNote("");
    setImageUrl("");
    setErrorMsg(null);
    setFormOpen(true);
  };

  const openEditForm = (row: PetPassportRow) => {
    setEditingId(row.id);
    setPetName(row.pet_name);
    setPetType(row.pet_type);
    setBreed(row.breed || "");
    setGender(row.gender);
    setBirthday(row.birthday || "");
    setAdoptionDate(row.adoption_date || "");
    setIdTagNumber(row.id_tag_number || "");
    setFeatures(row.features || "");
    setNextVaccineDate(row.next_vaccine_date || "");
    setNextDewormDate(row.next_deworm_date || "");
    setMedicalNote(row.medical_note || "");
    setImageUrl(row.image_url || "");
    setErrorMsg(null);
    setFormOpen(true);
  };

  const handleImageFile = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    setErrorMsg(null);
    try {
      const url = await uploadPetImage(supabaseBrowser(), file, { folder: "passports" });
      if (url) setImageUrl(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "相片上載失敗");
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/pet-passports", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          pet_name: petName,
          pet_type: petType,
          breed,
          gender,
          birthday,
          adoption_date: adoptionDate,
          id_tag_number: idTagNumber,
          features,
          next_vaccine_date: nextVaccineDate,
          next_deworm_date: nextDewormDate,
          medical_note: medicalNote,
          image_url: imageUrl,
        }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "儲存失敗");
      setFormOpen(false);
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "儲存失敗");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (row: PetPassportRow) => {
    if (!window.confirm(`確定永久刪除「${row.pet_name}」的私人毛孩護照嗎？刪除後無法還原。`)) return;
    setBusyId(row.id);
    try {
      const res = await fetch(`/api/pet-passports?id=${encodeURIComponent(row.id)}`, {
        method: "DELETE",
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "刪除失敗");
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "刪除失敗");
    } finally {
      setBusyId("");
    }
  };

  const isBird = petType === "bird";

  return (
    <div
      className="fixed inset-0 z-[1600] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-black text-slate-900">🪪 我的毛孩電子護照</h2>
            <p className="mt-0.5 text-xs font-semibold text-emerald-700">
              🔒 100% 私人檔案・僅你本人可見・永不公開晶片或腳環號碼
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-100 px-3 py-1.5 text-sm font-black text-slate-600 hover:bg-slate-200"
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          {migrationPending ? (
            <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-bold text-amber-900">
              毛孩護照資料表 `pet_passports` 尚未建立，請先在 Supabase SQL Editor 執行 `supabase/migrations/051_pet_passports.sql`。
            </div>
          ) : null}

          {errorMsg ? (
            <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs font-bold text-red-700">
              {errorMsg}
            </div>
          ) : null}

          {formOpen ? (
            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-slate-900">
                  {editingId ? "✏️ 編輯毛孩護照" : "＋ 新增毛孩護照"}
                </h3>
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800"
                >
                  ← 返回列表
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-black text-slate-700">毛孩名字 *</label>
                  <input
                    required
                    value={petName}
                    onChange={(e) => setPetName(e.target.value)}
                    placeholder="例如：豆豆 / Mimi"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-700">物種 *</label>
                  <select
                    value={petType}
                    onChange={(e) => setPetType(e.target.value as PetPassportRow["pet_type"])}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                  >
                    <option value="cat">🐱 貓咪</option>
                    <option value="dog">🐶 狗狗</option>
                    <option value="bird">🦜 鸚鵡 / 雀鳥</option>
                    <option value="other">🐾 其他寵物</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-700">品種（選填）</label>
                  <input
                    value={breed}
                    onChange={(e) => setBreed(e.target.value)}
                    placeholder={isBird ? "例如：亞歷山大鸚鵡、和尚鸚鵡" : "例如：唐貓、哥基、柴犬"}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-black text-slate-700">性別</label>
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value as PetPassportRow["gender"])}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-semibold"
                    >
                      <option value="unknown">未知</option>
                      <option value="male">♂️ 男仔</option>
                      <option value="female">♀️ 女仔</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-black text-slate-700">🎂 生日（選填）</label>
                    <input
                      type="date"
                      value={birthday}
                      onChange={(e) => setBirthday(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-700">🏡 領養紀念日 / Gotcha Day（選填）</label>
                  <input
                    type="date"
                    value={adoptionDate}
                    onChange={(e) => setAdoptionDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-3.5">
                <label className="block text-xs font-black text-emerald-900">
                  {isBird
                    ? "💍 腳環號碼（選填・僅自己備忘，永不公開）"
                    : "💾 晶片號碼（選填・僅自己備忘，永不公開）"}
                </label>
                <input
                  value={idTagNumber}
                  onChange={(e) => setIdTagNumber(e.target.value)}
                  placeholder={isBird ? "例如：HK-2025-088（一鍵 SOS 時不會公開）" : "例如：900123456789012（一鍵 SOS 時不會公開）"}
                  className="mt-1.5 w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-sm font-semibold"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-black text-slate-700">💉 下次打針 / 體檢日期</label>
                  <input
                    type="date"
                    value={nextVaccineDate}
                    onChange={(e) => setNextVaccineDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-black text-slate-700">💊 下次杜蟲 / 防心絲蟲日期</label>
                  <input
                    type="date"
                    value={nextDewormDate}
                    onChange={(e) => setNextDewormDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700">📷 毛孩正面清晰近照</label>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <label className="cursor-pointer rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-black text-slate-700 hover:bg-slate-200">
                    {uploading ? "上載中…" : "選擇相片上載"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void handleImageFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  <input
                    type="url"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="或貼上相片網址"
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                  />
                </div>
                {imageUrl ? (
                  <img src={imageUrl} alt="預覽" className="mt-2 h-24 w-24 rounded-xl object-cover" />
                ) : null}
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700">✨ 外觀特徵（用於緊急尋寵快速導入）</label>
                <textarea
                  rows={2}
                  value={features}
                  onChange={(e) => setFeatures(e.target.value)}
                  placeholder="例如：橘白色、左耳剪耳、戴紅色頸圈、驚陌生人…"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700">🏥 醫療／過敏／常用診所備忘（私人）</label>
                <input
                  value={medicalNote}
                  onChange={(e) => setMedicalNote(e.target.value)}
                  placeholder="選填，例如：對雞肉過敏、常睇中西區方舟獸醫"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-black text-slate-700"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-black text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                >
                  {saving ? "儲存中…" : "💾 儲存毛孩護照"}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-gradient-to-r from-orange-50 via-amber-50/60 to-emerald-50/70 p-4 ring-1 ring-orange-200/70">
                <div className="text-xs font-semibold leading-relaxed text-slate-700">
                  平時幫你記低打針／杜蟲日期；萬一走失，一撳即可將毛孩相片與特徵帶入 SOS 報料（自動隱藏晶片／腳環號碼）。
                </div>
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="shrink-0 rounded-xl bg-orange-500 px-4 py-2 text-xs font-black text-white shadow-sm hover:bg-orange-600"
                >
                  ＋ 新增毛孩
                </button>
              </div>

              {loading ? (
                <div className="py-10 text-center text-sm font-semibold text-slate-500">載入中…</div>
              ) : items.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-slate-200 py-10 text-center">
                  <div className="text-4xl">🪪</div>
                  <div className="mt-2 text-base font-black text-slate-900">尚未建立毛孩電子護照</div>
                  <p className="mt-1 text-xs font-semibold text-slate-500">
                    免費登記你的毛孩資料，安全保密、隨時可刪。
                  </p>
                  <button
                    type="button"
                    onClick={openCreateForm}
                    className="mt-4 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-black text-white hover:bg-emerald-700"
                  >
                    ＋ 建立第一張毛孩護照
                  </button>
                </div>
              ) : (
                items.map((pet) => {
                  const sp = SPECIES_INFO[pet.pet_type] ?? SPECIES_INFO.other;
                  const vacDays = getDaysUntil(pet.next_vaccine_date);
                  const dewDays = getDaysUntil(pet.next_deworm_date);
                  const bdayInfo = getNextAnnualMilestone(pet.birthday);
                  const adoptInfo = getNextAnnualMilestone(pet.adoption_date);
                  const revealed = Boolean(revealedIds[pet.id]);
                  const tagLabel = pet.pet_type === "bird" ? "💍 腳環號碼" : "💾 晶片號碼";

                  return (
                    <div
                      key={pet.id}
                      className="space-y-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm"
                    >
                      {/* 自動生成橫向橙米色護照卡＋創站會員徽章＋QR Code＋下載／分享 */}
                      <PetPassportCard passport={pet} compact />

                      <div className="flex flex-wrap items-start gap-4 border-t border-slate-100 pt-3">
                        {pet.image_url ? (
                          <img
                            src={pet.image_url}
                            alt={pet.pet_name}
                            className="h-20 w-20 shrink-0 rounded-2xl object-cover ring-1 ring-slate-200"
                          />
                        ) : (
                          <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-orange-50 text-3xl">
                            {sp.icon}
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-lg font-black text-slate-900">{pet.pet_name}</h3>
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                              {sp.icon} {sp.label}
                              {pet.breed ? ` · ${pet.breed}` : ""}
                            </span>
                            {pet.birthday ? (
                              <span className="text-xs font-semibold text-slate-500">🎂 {pet.birthday}</span>
                            ) : null}
                            {pet.adoption_date ? (
                              <span className="text-xs font-semibold text-rose-600">🏡 領養日 {pet.adoption_date}</span>
                            ) : null}
                          </div>

                          {(bdayInfo || adoptInfo) ? (
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              {bdayInfo ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    downloadAnniversaryIcs({
                                      petName: pet.pet_name,
                                      kind: "birthday",
                                      dateCompact: bdayInfo.nextDateCompact,
                                    })
                                  }
                                  title="點擊下載 .ics 加入手機日曆，每年自動提醒"
                                  className={[
                                    "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-black transition",
                                    bdayInfo.daysUntil <= 30
                                      ? "bg-pink-100 text-pink-800 ring-1 ring-pink-300 hover:bg-pink-200"
                                      : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                                  ].join(" ")}
                                >
                                  <span>🎂</span>
                                  <span>
                                    {bdayInfo.daysUntil === 0
                                      ? `今日 ${bdayInfo.yearsTurning} 歲生日！🎉`
                                      : `距離 ${bdayInfo.yearsTurning} 歲生日還有 ${bdayInfo.daysUntil} 日`}
                                  </span>
                                  <span className="ml-0.5 underline">📅 加日曆</span>
                                </button>
                              ) : null}
                              {adoptInfo ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    downloadAnniversaryIcs({
                                      petName: pet.pet_name,
                                      kind: "adoption",
                                      dateCompact: adoptInfo.nextDateCompact,
                                    })
                                  }
                                  title="點擊下載 .ics 加入手機日曆，每年自動提醒"
                                  className={[
                                    "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-black transition",
                                    adoptInfo.daysUntil <= 30
                                      ? "bg-amber-100 text-amber-900 ring-1 ring-amber-300 hover:bg-amber-200"
                                      : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                                  ].join(" ")}
                                >
                                  <span>🏡</span>
                                  <span>
                                    {adoptInfo.daysUntil === 0
                                      ? `今日領養滿 ${adoptInfo.yearsTurning} 週年！💛`
                                      : `領養 ${adoptInfo.yearsTurning} 週年倒數 ${adoptInfo.daysUntil} 日`}
                                  </span>
                                  <span className="ml-0.5 underline">📅 加日曆</span>
                                </button>
                              ) : null}
                            </div>
                          ) : null}

                          {pet.id_tag_number ? (
                            <div className="mt-1.5 flex items-center gap-2 text-xs font-bold text-emerald-800">
                              <span>
                                {tagLabel}：{revealed ? pet.id_tag_number : maskIdTag(pet.id_tag_number)}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setRevealedIds((prev) => ({ ...prev, [pet.id]: !prev[pet.id] }))
                                }
                                className="rounded-lg bg-emerald-50 px-2 py-0.5 text-[11px] font-black text-emerald-700 hover:bg-emerald-100"
                              >
                                {revealed ? "隱藏" : "顯示"}
                              </button>
                            </div>
                          ) : null}

                          {pet.features ? (
                            <p className="mt-1.5 text-xs font-medium text-slate-600">{pet.features}</p>
                          ) : null}

                          {pet.medical_note ? (
                            <div className="mt-1 text-[11px] font-semibold text-slate-500">
                              🏥 私人備忘：{pet.medical_note}
                            </div>
                          ) : null}

                          {(vacDays !== null || dewDays !== null) ? (
                            <div className="mt-2.5 flex flex-wrap items-center gap-2">
                              {vacDays !== null ? (
                                <span
                                  className={[
                                    "rounded-full px-2.5 py-0.5 text-[11px] font-black",
                                    vacDays <= 14
                                      ? "bg-red-50 text-red-700 ring-1 ring-red-200"
                                      : "bg-sky-50 text-sky-800 ring-1 ring-sky-200",
                                  ].join(" ")}
                                >
                                  💉 下次打針：{vacDays < 0 ? `已過期 ${Math.abs(vacDays)} 日` : vacDays === 0 ? "今日到期" : `${vacDays} 日後`}
                                </span>
                              ) : null}
                              {dewDays !== null ? (
                                <span
                                  className={[
                                    "rounded-full px-2.5 py-0.5 text-[11px] font-black",
                                    dewDays <= 7
                                      ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                                      : "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200",
                                  ].join(" ")}
                                >
                                  💊 下次杜蟲：{dewDays < 0 ? `已過期 ${Math.abs(dewDays)} 日` : dewDays === 0 ? "今日到期" : `${dewDays} 日後`}
                                </span>
                              ) : null}
                              <Link
                                href="/shop"
                                onClick={onClose}
                                className="text-[11px] font-black text-orange-600 underline hover:text-orange-700"
                              >
                                🩺 睇體檢／獸醫套餐 →
                              </Link>
                            </div>
                          ) : null}
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                        <button
                          type="button"
                          onClick={() =>
                            onImportToSos({
                              pet_name: pet.pet_name,
                              pet_type: pet.pet_type,
                              breed: pet.breed || "",
                              features: pet.features || "",
                              image_url: pet.image_url || "",
                            })
                          }
                          className="rounded-xl bg-red-600 px-3.5 py-2 text-xs font-black text-white shadow-sm hover:bg-red-700"
                        >
                          🚨 一鍵導入 SOS 報料
                        </button>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditForm(pet)}
                            className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-black text-slate-700 hover:bg-slate-200"
                          >
                            ✏️ 編輯
                          </button>
                          <button
                            type="button"
                            disabled={busyId === pet.id}
                            onClick={() => void handleDelete(pet)}
                            className="rounded-xl bg-red-50 px-3 py-1.5 text-xs font-black text-red-700 hover:bg-red-100 disabled:opacity-60"
                          >
                            刪除
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
