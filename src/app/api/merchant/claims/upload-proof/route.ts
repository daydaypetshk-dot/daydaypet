export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { supabaseAdmin } from "@/lib/supabase/admin";

const PRIVATE_PROOF_BUCKET = "merchant-proofs";
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "請選擇要上載嘅證明圖片" }, { status: 400 });
    }
    if (file.size <= 0) {
      return NextResponse.json({ error: "圖片檔案內容為空" }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: "證明圖片上限為 5MB，請揀較細嘅相片" }, { status: 400 });
    }

    const mime = String(file.type || "").toLowerCase();
    const ext = ALLOWED_MIME_EXT[mime] || (mime.startsWith("image/") ? "jpg" : "");
    if (!ext) {
      return NextResponse.json({ error: "只支援 JPG / PNG / WEBP 圖片格式" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const proofPath = `claims/${randomUUID()}.${ext}`;
    const admin = supabaseAdmin();

    const { error: uploadError } = await admin.storage
      .from(PRIVATE_PROOF_BUCKET)
      .upload(proofPath, buffer, {
        contentType: mime || "image/jpeg",
        cacheControl: "3600",
        upsert: false,
      });

    if (uploadError) {
      return NextResponse.json({ error: `上載失敗：${uploadError.message}` }, { status: 500 });
    }

    // Never return a public URL — merchant-proofs is a private bucket only readable via Admin signed URLs
    return NextResponse.json({ ok: true, proofPath });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "證明圖片上載失敗，請稍後再試" },
      { status: 500 },
    );
  }
}
