-- 051: Private Pet Passport (strictly owner-only RLS; supports microchip & bird leg-band numbers)

create table if not exists public.pet_passports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  pet_name text not null,
  pet_type text not null default 'cat' check (pet_type in ('cat', 'dog', 'bird', 'other')),
  breed text,
  gender text not null default 'unknown' check (gender in ('male', 'female', 'unknown')),
  birthday date,
  id_tag_number text,
  features text not null default '',
  next_vaccine_date date,
  next_deworm_date date,
  medical_note text,
  image_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists pet_passports_user_idx
  on public.pet_passports (user_id, created_at desc);

create or replace function public.set_pet_passports_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_pet_passports_updated_at on public.pet_passports;
create trigger trg_pet_passports_updated_at
before update on public.pet_passports
for each row
execute function public.set_pet_passports_updated_at();

alter table public.pet_passports enable row level security;

-- Strictly private: ONLY the signed-in owner can read, insert, update, or delete their own pets
drop policy if exists "pet_passports_owner_only" on public.pet_passports;
create policy "pet_passports_owner_only"
  on public.pet_passports
  for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
