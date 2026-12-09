"use client";

import { useState } from "react";

import type { ContactIdentityType } from "@/lib/pets/contact-identity";
import type { PetInsert } from "@/lib/pets/db";

type PetCaseType = PetInsert["case_type"];
type PetType = PetInsert["pet_type"];

export type AiParsedAdminFill = {
  pet_name: string;
  pet_type: PetType;
  breed: string | null;
  case_type: PetCaseType;
  source_type: ContactIdentityType;
  district: string | null;
  location: string;
  lost_time: string;
  features: string;
  phone: string;
  source_link: string | null;
  image_url: string;
  latitude: number | null;
  longitude: number | null;
  usedAi: boolean;
  is_relevant: boolean;
  reject_reason: string | null;
  fallbackReason?: string | null;
};

type AiPostParserBoxProps = {
  onApplyParsed: (data: AiParsedAdminFill) => void;
};

/**
 * Admin helper box: paste any public/private Facebook or Threads pet post and auto-fill the case form via AI.
 */
export default function AiPostParserBox({ onApplyParsed }: AiPostParserBoxProps) {
  const [postText, setPostText] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [parsing, setParsing] = useState(false);
  const [notice, setNotice] = useState<{ tone: "success" | "warn" | "error"; text: string } | null>(null);

  const handleParse = async () => {
    if (parsing) return;
    if (!postText.trim()) {
      setNotice({ tone: "error", text: "請先貼上 Facebook 或 Threads 帖文文字內容。" });
      return;
    }

    setParsing(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/parse-pet-post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: postText,
          sourceUrl: sourceUrl.trim() || undefined,
          imageUrl: imageUrl.trim() || undefined,
          persistImage: true,
        }),
      });

      const json = (await res.json().catch(() => null)) as
        | {
            ok?: boolean;
            error?: string;
            parsed?: {
              is_relevant: boolean;
              reject_reason: string | null;
              pet_name: string;
              pet_type: PetType;
              breed: string | null;
              case_type: PetCaseType;
              source_type: ContactIdentityType;
              district: string | null;
              location: string;
              lost_time: string;
              features: string;
              phone: string;
              usedAi: boolean;
              fallbackReason?: string | null;
            };
            coordinates?: { lat: number; lng: number; label: string } | null;
            sourceUrl?: string | null;
            imageUrl?: string;
          }
        | null;

      if (!res.ok || !json?.ok || !json.parsed) {
        throw new Error(json?.error || "解析失敗，請稍後再試。");
      }

      const p = json.parsed;
      onApplyParsed({
        pet_name: p.pet_name,
        pet_type: p.pet_type,
        breed: p.breed,
        case_type: p.case_type,
        source_type: p.source_type,
        district: p.district,
        location: p.location,
        lost_time: p.lost_time,
        features: p.features,
        phone: p.phone,
        source_link: json.sourceUrl ?? (sourceUrl.trim() || null),
        image_url: json.imageUrl ?? "",
        latitude: json.coordinates?.lat ?? null,
        longitude: json.coordinates?.lng ?? null,
        usedAi: p.usedAi,
        is_relevant: p.is_relevant,
        reject_reason: p.reject_reason,
        fallbackReason: p.fallbackReason,
      });

      const coordMsg = json.coordinates ? "已自動定位座標" : "未能自動定位，請手動搜尋或填寫座標";
      if (!p.is_relevant) {
        setNotice({
          tone: "warn",
          text: `⚠️ AI 提示此帖可能非有效求助帖（${p.reject_reason || "疑為領養或已尋回"}），但仍已幫你預填下方表單供覆核。${coordMsg}。`,
        });
      } else if (!p.usedAi) {
        setNotice({
          tone: "warn",
          text: `已使用規則模式預填表單（${p.fallbackReason || "未設定 GEMINI_API_KEY"}）；${coordMsg}。`,
        });
      } else {
        setNotice({
          tone: "success",
          text: `✨ Gemini AI 已自動解析並填入下方表單（${coordMsg}），核對後即可直接提交上架！`,
        });
      }
    } catch (error) {
      setNotice({
        tone: "error",
        text: error instanceof Error && error.message ? error.message : "解析失敗，請稍後再試。",
      });
    } finally {
      setParsing(false);
    }
  };

  return (
    <div className="mt-4 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-black text-indigo-950">✨ AI 帖文一鍵解析（公開／私人群組通用）</div>
          <div className="mt-0.5 text-xs font-semibold text-indigo-700">
            複製 Facebook／Threads 走失帖文貼上，自動抽出種類、品種、18 區、地點、座標、電話及特徵並填入下方表單
          </div>
        </div>
        {(postText || sourceUrl || imageUrl) ? (
          <button
            type="button"
            onClick={() => {
              setPostText("");
              setSourceUrl("");
              setImageUrl("");
              setNotice(null);
            }}
            className="rounded-xl bg-white px-3 py-1.5 text-xs font-black text-slate-600 ring-1 ring-indigo-200 hover:bg-indigo-100"
          >
            清空
          </button>
        ) : null}
      </div>

      <div className="mt-3 space-y-2.5">
        <textarea
          value={postText}
          onChange={(e) => setPostText(e.target.value)}
          rows={4}
          placeholder="將 Facebook / Threads 帖文內容整段貼在這裡（例：緊急尋貓！昨晚 9 點喺將軍澳寶琳邨走失一隻橙色唐貓，戴紅色頸圈，有晶片，見到請電 9123 4567…）"
          className="w-full rounded-2xl border border-indigo-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none"
        />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            placeholder="原帖連結（選填，https://www.facebook.com/...）"
            className="w-full rounded-2xl border border-indigo-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none"
          />
          <input
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            placeholder="FB 圖片網址（選填，會自動轉存 Supabase）"
            className="w-full rounded-2xl border border-indigo-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="text-[11px] font-semibold text-indigo-700/80">
            支援 Gemini AI 自動過濾與解析；未設定 `GEMINI_API_KEY` 時會自動切換規則模式
          </div>
          <button
            type="button"
            onClick={() => void handleParse()}
            disabled={parsing}
            className={[
              "rounded-2xl bg-indigo-600 px-4 py-2.5 text-xs font-black text-white shadow-sm transition",
              parsing ? "cursor-not-allowed opacity-70" : "hover:bg-indigo-700",
            ].join(" ")}
          >
            {parsing ? "⏳ AI 解析中…" : "✨ AI 自動解析並填表"}
          </button>
        </div>

        {notice ? (
          <div
            className={[
              "rounded-2xl px-3.5 py-2.5 text-xs font-bold ring-1",
              notice.tone === "success"
                ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                : notice.tone === "warn"
                  ? "bg-amber-50 text-amber-900 ring-amber-200"
                  : "bg-red-50 text-red-700 ring-red-200",
            ].join(" ")}
          >
            {notice.text}
          </div>
        ) : null}
      </div>
    </div>
  );
}
