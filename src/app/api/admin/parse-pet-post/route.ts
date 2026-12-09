export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";

import { assertAdminServer } from "@/lib/auth/role";
import {
  geocodeHongKongServer,
  parsePetPostWithAi,
  persistRemoteImageToSupabase,
} from "@/lib/pets/ai-post-parser";

type ParsePostBody = {
  text?: string;
  sourceUrl?: string;
  imageUrl?: string;
  postedAt?: string;
  persistImage?: boolean;
};

export async function POST(req: NextRequest) {
  const guard = await assertAdminServer();
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  let body: ParsePostBody;
  try {
    body = (await req.json()) as ParsePostBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const text = String(body.text ?? "").trim();
  const sourceUrl = String(body.sourceUrl ?? "").trim();
  const imageUrl = String(body.imageUrl ?? "").trim();

  if (!text) {
    return NextResponse.json({ error: "請先貼上 Facebook 或 Threads 帖文內容。" }, { status: 400 });
  }

  const parsed = await parsePetPostWithAi({
    text,
    sourceUrl: sourceUrl || null,
    imageUrl: imageUrl || null,
    postedAt: body.postedAt || null,
  });

  const coordinates = await geocodeHongKongServer(parsed.location, parsed.district);
  const persistedImageUrl =
    imageUrl && body.persistImage !== false
      ? await persistRemoteImageToSupabase(imageUrl, "fb-manual")
      : imageUrl;

  return NextResponse.json({
    ok: true,
    parsed,
    coordinates,
    sourceUrl: sourceUrl || null,
    imageUrl: persistedImageUrl || "",
  });
}
