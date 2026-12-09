export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { supabaseAdmin } from "@/lib/supabase/admin";

const ALLOWED_EVENTS = new Set([
  "view",
  "call",
  "navigate",
  "website",
  "booking",
  "whatsapp_order",
  "shop_click",
]);

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const placeId = String(id || "").trim();
  if (!placeId) return NextResponse.json({ ok: false }, { status: 400 });

  const body = (await req.json().catch(() => null)) as { eventType?: string } | null;
  const eventType = String(body?.eventType || "").trim();
  if (!ALLOWED_EVENTS.has(eventType)) {
    return NextResponse.json({ ok: false, error: "Invalid eventType" }, { status: 400 });
  }

  try {
    const admin = supabaseAdmin();
    await admin.from("guide_place_events").insert({
      place_id: placeId,
      event_type: eventType,
    });
  } catch {
    // Gracefully ignore if migration 050 hasn't been executed yet
  }

  return NextResponse.json({ ok: true });
}
