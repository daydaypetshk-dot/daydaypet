export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

import { getSignedInUserServer, getUserRoleServer } from "@/lib/auth/role";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type SecondhandItemRow = {
  id: string;
  user_id: string | null;
  status: "pending" | "approved" | "sold" | "rejected";
  title: string;
  category: string;
  condition: string;
  is_free: boolean;
  price_hkd: number;
  district: string;
  trade_method: string;
  seller_name: string | null;
  whatsapp_number: string | null;
  contact_info: string | null;
  description: string;
  image_url: string | null;
  image_urls: string[];
  admin_note: string | null;
  created_at: string;
  updated_at: string;
};

function sanitizeHttpUrl(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol === "http:" || u.protocol === "https:") return u.toString();
  } catch {
    return null;
  }
  return null;
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const mine = url.searchParams.get("mine") === "1";
  const statusFilter = String(url.searchParams.get("status") || "approved").trim();

  const user = await getSignedInUserServer();
  const admin = supabaseAdmin();

  let query = admin
    .from("secondhand_items")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(120);

  if (mine) {
    if (!user) {
      return NextResponse.json({ error: "請先登入會員，即可查看你發佈的二手物品。" }, { status: 401 });
    }
    query = query.eq("user_id", user.id);
  } else if (statusFilter === "sold") {
    query = query.eq("status", "sold");
  } else if (statusFilter === "all") {
    query = query.in("status", ["approved", "sold"]);
  } else {
    query = query.eq("status", "approved");
  }

  const { data, error } = await query;
  if (error) {
    if (error.message.includes("secondhand_items") || error.code === "42P01") {
      return NextResponse.json({
        ok: true,
        migrationPending: true,
        items: [],
        viewerUserId: user?.id ?? null,
      });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    migrationPending: false,
    items: (data ?? []) as SecondhandItemRow[],
    viewerUserId: user?.id ?? null,
  });
}

export async function POST(req: NextRequest) {
  const user = await getSignedInUserServer();
  if (!user) {
    return NextResponse.json({ error: "請先登入會員，再發佈二手或免費轉贈物品。" }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "無效的請求內容" }, { status: 400 });

  const title = String(body.title ?? "").trim();
  const category = String(body.category ?? "其他用品").trim() || "其他用品";
  const condition = String(body.condition ?? "9成新").trim() || "9成新";
  const is_free = Boolean(body.is_free);
  const price_hkd = is_free ? 0 : Math.max(0, Number(body.price_hkd) || 0);
  const district = String(body.district ?? "全港").trim() || "全港";
  const trade_method = String(body.trade_method ?? "港鐵站面交").trim() || "港鐵站面交";
  const seller_name =
    String(body.seller_name ?? "").trim() ||
    String(user.user_metadata?.full_name || user.email?.split("@")[0] || "日日寵會員");
  const whatsapp_number = String(body.whatsapp_number ?? "").trim() || null;
  const contact_info = String(body.contact_info ?? "").trim() || null;
  const description = String(body.description ?? "").trim();
  const image_url = sanitizeHttpUrl(body.image_url);

  if (!title) return NextResponse.json({ error: "請填寫物品名稱" }, { status: 400 });
  if (!is_free && (!Number.isFinite(price_hkd) || price_hkd <= 0)) {
    return NextResponse.json({ error: "請輸入有效的港幣售價，或勾選「免費贈送」" }, { status: 400 });
  }
  if (!whatsapp_number && !contact_info) {
    return NextResponse.json({ error: "請填寫 WhatsApp 電話或其他聯絡方式至少一項" }, { status: 400 });
  }
  if (!description || description.length < 3) {
    return NextResponse.json({ error: "請簡短描述物品狀況或交收安排" }, { status: 400 });
  }

  const role = await getUserRoleServer(user.id, user.email);
  const initialStatus: SecondhandItemRow["status"] = role === "admin" ? "approved" : "pending";

  const admin = supabaseAdmin();
  const { data, error } = await admin
    .from("secondhand_items")
    .insert({
      user_id: user.id,
      status: initialStatus,
      title,
      category,
      condition,
      is_free,
      price_hkd,
      district,
      trade_method,
      seller_name,
      whatsapp_number,
      contact_info,
      description,
      image_url,
      image_urls: image_url ? [image_url] : [],
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({
    ok: true,
    item: data as SecondhandItemRow,
    autoApproved: initialStatus === "approved",
  });
}

export async function PATCH(req: NextRequest) {
  const user = await getSignedInUserServer();
  if (!user) return NextResponse.json({ error: "請先登入" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { id?: string; status?: string } | null;
  const id = String(body?.id || "").trim();
  const nextStatus = String(body?.status || "").trim();
  if (!id) return NextResponse.json({ error: "缺少物品 ID" }, { status: 400 });
  if (nextStatus !== "sold" && nextStatus !== "approved") {
    return NextResponse.json({ error: "只可切換為「已售出／已贈出」或「出售中」" }, { status: 400 });
  }

  const admin = supabaseAdmin();
  const { data: existing } = await admin
    .from("secondhand_items")
    .select("id, user_id")
    .eq("id", id)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: "找不到該二手物品" }, { status: 404 });
  if (existing.user_id !== user.id) {
    return NextResponse.json({ error: "只有發佈者可以更新狀態" }, { status: 403 });
  }

  const { data, error } = await admin
    .from("secondhand_items")
    .update({ status: nextStatus })
    .eq("id", id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, item: data as SecondhandItemRow });
}
