export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import PetPassportCard from "@/components/passport/PetPassportCard";
import { SiteFooter } from "@/components/SiteFooterNotice";
import UnifiedSiteHeader from "@/components/UnifiedSiteHeader";
import {
  formatPassportNumber,
  isFoundingMemberNumber,
  syncAndGetPassportRegistry,
} from "@/lib/passport/registry";
import { supabaseAdmin } from "@/lib/supabase/admin";

type PublicPassportRow = {
  id: string;
  pet_name: string;
  pet_type: "cat" | "dog" | "bird" | "other";
  breed: string | null;
  gender: "male" | "female" | "unknown";
  birthday: string | null;
  features: string | null;
  image_url: string | null;
};

async function loadPublicPassport(id: string) {
  const admin = supabaseAdmin();
  const { data } = await admin
    .from("pet_passports")
    .select("id,pet_name,pet_type,breed,gender,birthday,features,image_url")
    .eq("id", id)
    .maybeSingle();

  if (!data) return null;
  const reg = await syncAndGetPassportRegistry();
  const num = reg.byPassportId[data.id] ?? null;
  return {
    ...(data as PublicPassportRow),
    passport_number: num,
    is_founding_member: isFoundingMemberNumber(num),
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const passport = await loadPublicPassport(id);
  if (!passport) {
    return { title: "找不到毛孩護照｜日日寵 DayDayPet" };
  }
  const noText = formatPassportNumber(passport.passport_number);
  return {
    title: `${passport.pet_name} 的毛孩護照（${noText}）｜日日寵 DayDayPet`,
    description: `日日寵香港毛孩電子護照 ${noText}${passport.is_founding_member ? " · 🏅 創站會員" : ""}｜${passport.pet_name}${passport.breed ? `（${passport.breed}）` : ""}`,
  };
}

export default async function PublicPassportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const passport = await loadPublicPassport(id);
  if (!passport) notFound();

  return (
    <div className="min-h-[100svh] bg-[#faf8f5] text-slate-900">
      <UnifiedSiteHeader activeNav="sos" />

      <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-black text-orange-700">🐾 日日寵 DayDayPet</div>
            <h1 className="text-2xl font-black text-slate-900">
              {passport.pet_name} 的毛孩護照
            </h1>
          </div>
          <Link
            href="/"
            className="inline-flex min-h-[40px] items-center justify-center rounded-2xl border border-slate-200 bg-white px-4 py-2 text-xs font-black text-slate-700 shadow-sm hover:bg-slate-50"
          >
            🗺️ 返回日日寵首頁
          </Link>
        </div>

        <div className="rounded-3xl border border-amber-200/80 bg-white p-4 shadow-sm sm:p-6">
          <PetPassportCard passport={passport} />

          {passport.features ? (
            <div className="mt-5 rounded-2xl bg-amber-50/70 p-4 text-sm font-medium leading-relaxed text-slate-800 ring-1 ring-amber-200/70">
              <div className="mb-1 text-xs font-black text-amber-900">✨ 毛孩外觀特徵</div>
              <div className="whitespace-pre-line">{passport.features}</div>
            </div>
          ) : null}

          <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold leading-relaxed text-slate-600">
            🔒 為保障毛孩及主人私隱，晶片／腳環號碼、醫療備忘及聯絡電話均受保密保護，唔會喺公開護照頁顯示。
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
