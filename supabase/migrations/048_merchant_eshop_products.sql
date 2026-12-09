-- 048: Merchant E-Shop product & service showcase (Phase 1: WhatsApp 1-click order + external shop link)

create table if not exists public.merchant_products (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.guide_places(id) on delete cascade,
  merchant_id uuid references auth.users(id) on delete set null,
  title text not null,
  description text not null default '',
  price_hkd numeric(10, 2) not null check (price_hkd >= 0),
  original_price_hkd numeric(10, 2),
  badge_text text,
  image_url text,
  purchase_url text,
  whatsapp_number text,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists merchant_products_place_active_idx
  on public.merchant_products (place_id, is_active, sort_order, created_at desc);

create or replace function public.set_merchant_products_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_merchant_products_updated_at on public.merchant_products;
create trigger trg_merchant_products_updated_at
before update on public.merchant_products
for each row
execute function public.set_merchant_products_updated_at();

alter table public.merchant_products enable row level security;

drop policy if exists "merchant_products_public_read" on public.merchant_products;
create policy "merchant_products_public_read"
  on public.merchant_products
  for select
  to anon, authenticated
  using (is_active = true);

drop policy if exists "merchant_products_owner_all" on public.merchant_products;
create policy "merchant_products_owner_all"
  on public.merchant_products
  for all
  to authenticated
  using (
    exists (
      select 1 from public.guide_places gp
      where gp.id = merchant_products.place_id and gp.merchant_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.guide_places gp
      where gp.id = merchant_products.place_id and gp.merchant_id = auth.uid()
    )
  );

drop policy if exists "merchant_products_admin_all" on public.merchant_products;
create policy "merchant_products_admin_all"
  on public.merchant_products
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
