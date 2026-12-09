-- 049: Secondhand & free-giveaway pet supplies marketplace

create table if not exists public.secondhand_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'sold', 'rejected')),
  title text not null,
  category text not null default '其他用品',
  condition text not null default '9成新',
  is_free boolean not null default false,
  price_hkd numeric(10, 2) not null default 0 check (price_hkd >= 0),
  district text not null default '全港',
  trade_method text not null default '港鐵站面交',
  seller_name text,
  whatsapp_number text,
  contact_info text,
  description text not null default '',
  image_url text,
  image_urls jsonb not null default '[]'::jsonb,
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists secondhand_items_status_created_idx
  on public.secondhand_items (status, created_at desc);

create index if not exists secondhand_items_user_idx
  on public.secondhand_items (user_id, created_at desc);

create or replace function public.set_secondhand_items_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_secondhand_items_updated_at on public.secondhand_items;
create trigger trg_secondhand_items_updated_at
before update on public.secondhand_items
for each row
execute function public.set_secondhand_items_updated_at();

alter table public.secondhand_items enable row level security;

drop policy if exists "secondhand_items_public_read" on public.secondhand_items;
create policy "secondhand_items_public_read"
  on public.secondhand_items
  for select
  to anon, authenticated
  using (status in ('approved', 'sold'));

drop policy if exists "secondhand_items_own_read" on public.secondhand_items;
create policy "secondhand_items_own_read"
  on public.secondhand_items
  for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "secondhand_items_own_insert" on public.secondhand_items;
create policy "secondhand_items_own_insert"
  on public.secondhand_items
  for insert
  to authenticated
  with check (user_id = auth.uid() and status = 'pending');

drop policy if exists "secondhand_items_own_update" on public.secondhand_items;
create policy "secondhand_items_own_update"
  on public.secondhand_items
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and status in ('approved', 'sold', 'pending'));

drop policy if exists "secondhand_items_admin_all" on public.secondhand_items;
create policy "secondhand_items_admin_all"
  on public.secondhand_items
  for all
  to authenticated
  using (
    exists (select 1 from public.admin_users au where au.user_id = auth.uid())
    or exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role = 'admin')
  )
  with check (
    exists (select 1 from public.admin_users au where au.user_id = auth.uid())
    or exists (select 1 from public.user_roles ur where ur.user_id = auth.uid() and ur.role = 'admin')
  );
