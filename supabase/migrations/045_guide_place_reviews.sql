create table if not exists public.guide_place_reviews (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.guide_places(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null,
  author_avatar_url text,
  rating integer not null check (rating >= 1 and rating <= 5),
  content text not null,
  is_hidden boolean not null default false,
  merchant_reply text,
  merchant_replied_at timestamptz,
  merchant_replied_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists guide_place_reviews_place_created_idx
  on public.guide_place_reviews (place_id, created_at desc);

create index if not exists guide_place_reviews_user_idx
  on public.guide_place_reviews (user_id);

create or replace function public.set_guide_place_reviews_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_guide_place_reviews_updated_at on public.guide_place_reviews;
create trigger trg_guide_place_reviews_updated_at
before update on public.guide_place_reviews
for each row
execute function public.set_guide_place_reviews_updated_at();

alter table public.guide_place_reviews enable row level security;

drop policy if exists "guide_place_reviews_public_read" on public.guide_place_reviews;
create policy "guide_place_reviews_public_read"
  on public.guide_place_reviews
  for select
  to public
  using (is_hidden = false);

drop policy if exists "guide_place_reviews_auth_insert" on public.guide_place_reviews;
create policy "guide_place_reviews_auth_insert"
  on public.guide_place_reviews
  for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "guide_place_reviews_admin_all" on public.guide_place_reviews;
create policy "guide_place_reviews_admin_all"
  on public.guide_place_reviews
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
