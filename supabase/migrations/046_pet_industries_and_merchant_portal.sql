-- 046: Pet industries (insurance, transport), merchant claim requests, and monetization tiers

-- 1. Add monetization & promotion columns to guide_places
alter table public.guide_places
  add column if not exists plan_tier text not null default 'free';

alter table public.guide_places
  add column if not exists is_featured boolean not null default false;

alter table public.guide_places
  add column if not exists featured_until timestamptz;

alter table public.guide_places
  add column if not exists promo_title text;

alter table public.guide_places
  add column if not exists promo_description text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'guide_places_plan_tier_check'
  ) then
    alter table public.guide_places
      add constraint guide_places_plan_tier_check
      check (plan_tier in ('free', 'pro', 'featured'));
  end if;
end $$;

create index if not exists guide_places_featured_idx
  on public.guide_places (is_featured desc, plan_tier);

create index if not exists guide_places_merchant_id_idx
  on public.guide_places (merchant_id);

-- 2. Merchant claim requests table
create table if not exists public.merchant_claim_requests (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.guide_places(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  applicant_name text not null,
  applicant_phone text not null,
  applicant_email text not null,
  business_proof_note text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_note text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists merchant_claim_requests_status_idx
  on public.merchant_claim_requests (status, created_at desc);

create index if not exists merchant_claim_requests_user_idx
  on public.merchant_claim_requests (user_id, created_at desc);

create index if not exists merchant_claim_requests_place_idx
  on public.merchant_claim_requests (place_id);

create or replace function public.set_merchant_claim_requests_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_merchant_claim_requests_updated_at on public.merchant_claim_requests;
create trigger trg_merchant_claim_requests_updated_at
before update on public.merchant_claim_requests
for each row
execute function public.set_merchant_claim_requests_updated_at();

alter table public.merchant_claim_requests enable row level security;

drop policy if exists "merchant_claims_own_read" on public.merchant_claim_requests;
create policy "merchant_claims_own_read"
  on public.merchant_claim_requests
  for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "merchant_claims_own_insert" on public.merchant_claim_requests;
create policy "merchant_claims_own_insert"
  on public.merchant_claim_requests
  for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "merchant_claims_admin_all" on public.merchant_claim_requests;
create policy "merchant_claims_admin_all"
  on public.merchant_claim_requests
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

-- 3. Seed additional HK pet industry categories (Insurance & Transport) if not present
do $$
declare
  insurance_cat_id uuid;
  transport_cat_id uuid;
begin
  select id into insurance_cat_id from public.guide_categories where name = '寵物保險' limit 1;
  if insurance_cat_id is null then
    insert into public.guide_categories (name, icon, sort_order)
    values ('寵物保險', '🛡️', 80)
    returning id into insurance_cat_id;
  end if;

  if insurance_cat_id is not null then
    insert into public.guide_subcategories (category_id, name, sort_order)
    select insurance_cat_id, s.name, s.sort_order
    from (values ('醫療及手術保險', 10), ('意外及第三者責任', 20), ('網上即時投保', 30)) as s(name, sort_order)
    where not exists (
      select 1 from public.guide_subcategories gs
      where gs.category_id = insurance_cat_id and gs.name = s.name
    );
  end if;

  select id into transport_cat_id from public.guide_categories where name = '寵物交通' limit 1;
  if transport_cat_id is null then
    insert into public.guide_categories (name, icon, sort_order)
    values ('寵物交通', '🚗', 90)
    returning id into transport_cat_id;
  end if;

  if transport_cat_id is not null then
    insert into public.guide_subcategories (category_id, name, sort_order)
    select transport_cat_id, s.name, s.sort_order
    from (values ('寵物專車接送', 10), ('緊急醫療接送', 20), ('寵物移民及機場接送', 30)) as s(name, sort_order)
    where not exists (
      select 1 from public.guide_subcategories gs
      where gs.category_id = transport_cat_id and gs.name = s.name
    );
  end if;
end $$;
