export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { supabaseAdmin } from "@/lib/supabase/admin";

const GUIDE_PHOTOS_BUCKET = "guide-photos";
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
      return NextResponse.json({ error: "請選擇要上載嘅相片檔案" }, { status: 400 });
    }
    if (file.size <= 0) {
      return NextResponse.json({ error: "相片檔案內容為空" }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: "相片大小上限為 5MB，請揀較細嘅圖片" }, { status: 400 });
    }

    const mime = String(file.type || "").toLowerCase();
    const ext = ALLOWED_MIME_EXT[mime] || (mime.startsWith("image/") ? "jpg" : "");
    if (!ext) {
      return NextResponse.json({ error: "只支援 JPG / PNG / WEBP 圖片格式" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const storagePath = `submissions/${randomUUID()}.${ext}`;
    const admin = supabaseAdmin();

    const { error: uploadError } = await admin.storage
      .from(GUIDE_PHOTOS_BUCKET)
      .upload(storagePath, buffer, {
        contentType: mime || "image/jpeg",
        cacheControl: "31536000",
        upsert: false,
      });

    if (uploadError) {
      return NextResponse.json({ error: `上載失敗：${uploadError.message}` }, { status: 500 });
    }

    const { data } = admin.storage.from(GUIDE_PHOTOS_BUCKET).getPublicUrl(storagePath);
    if (!data?.publicUrl) {
      return NextResponse.json({ error: "無法取得相片連結" }, { status: 500 });
    }

    return NextResponse.json({ ok: true, url: data.publicUrl });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "相片上載失敗，請稍後再試" },
      { status: 500 },
    );
  }
}
