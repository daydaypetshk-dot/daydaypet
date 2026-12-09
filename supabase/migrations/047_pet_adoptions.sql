-- 047: Pet adoption wall (platform posts + external org links) and adoption center guide category

create table if not exists public.pet_adoptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  source_type text not null default 'organization' check (source_type in ('organization', 'community')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'adopted', 'rejected')),
  pet_name text not null,
  species text not null default 'cat' check (species in ('cat', 'dog', 'rabbit', 'bird', 'other')),
  breed text,
  gender text not null default 'unknown' check (gender in ('male', 'female', 'unknown')),
  age_text text,
  district text not null default '全港',
  neutered boolean not null default false,
  vaccinated boolean not null default false,
  microchipped boolean not null default false,
  organization_name text,
  external_apply_url text,
  contact_info text,
  story text not null default '',
  image_url text,
  image_urls jsonb not null default '[]'::jsonb,
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists pet_adoptions_status_created_idx
  on public.pet_adoptions (status, created_at desc);

create index if not exists pet_adoptions_species_idx
  on public.pet_adoptions (species, status);

create index if not exists pet_adoptions_user_idx
  on public.pet_adoptions (user_id, created_at desc);

create or replace function public.set_pet_adoptions_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_pet_adoptions_updated_at on public.pet_adoptions;
create trigger trg_pet_adoptions_updated_at
before update on public.pet_adoptions
for each row
execute function public.set_pet_adoptions_updated_at();

alter table public.pet_adoptions enable row level security;

drop policy if exists "pet_adoptions_public_read" on public.pet_adoptions;
create policy "pet_adoptions_public_read"
  on public.pet_adoptions
  for select
  to anon, authenticated
  using (status in ('approved', 'adopted'));

drop policy if exists "pet_adoptions_own_read" on public.pet_adoptions;
create policy "pet_adoptions_own_read"
  on public.pet_adoptions
  for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "pet_adoptions_own_insert" on public.pet_adoptions;
create policy "pet_adoptions_own_insert"
  on public.pet_adoptions
  for insert
  to authenticated
  with check (user_id = auth.uid() and status = 'pending');

drop policy if exists "pet_adoptions_own_update" on public.pet_adoptions;
create policy "pet_adoptions_own_update"
  on public.pet_adoptions
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and status in ('approved', 'adopted', 'pending'));

drop policy if exists "pet_adoptions_admin_all" on public.pet_adoptions;
create policy "pet_adoptions_admin_all"
  on public.pet_adoptions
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

-- Note: Adoption center links live directly on /adopt instead of guide_categories.
