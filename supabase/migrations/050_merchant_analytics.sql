-- 050: Merchant ROI analytics events (views, phone calls, map navigation, WhatsApp orders, shop clicks)

create table if not exists public.guide_place_events (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.guide_places(id) on delete cascade,
  event_type text not null check (
    event_type in ('view', 'call', 'navigate', 'website', 'booking', 'whatsapp_order', 'shop_click')
  ),
  created_at timestamptz not null default now()
);

create index if not exists guide_place_events_place_created_idx
  on public.guide_place_events (place_id, created_at desc);

create index if not exists guide_place_events_place_type_idx
  on public.guide_place_events (place_id, event_type);

alter table public.guide_place_events enable row level security;

-- Inserts happen via server API (service role); merchants & admins can read their own place stats
drop policy if exists "guide_place_events_owner_read" on public.guide_place_events;
create policy "guide_place_events_owner_read"
  on public.guide_place_events
  for select
  to authenticated
  using (
    exists (
      select 1 from public.guide_places gp
      where gp.id = guide_place_events.place_id and gp.merchant_id = auth.uid()
    )
    or exists (select 1 from public.admin_users au where au.user_id = auth.uid())
    or exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role = 'admin')
  );
