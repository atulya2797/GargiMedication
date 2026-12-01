-- Current Supabase schema for For Her Medicine App.
-- Run this only after backing up any production data you need to keep.

create extension if not exists pgcrypto;

create table if not exists public.medicines (
  id uuid primary key default gen_random_uuid(),
  shared_id text not null default 'for-her-shona-2026',
  name text not null,
  dosage text default '',
  time text not null,
  notes text default '',
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.medicines add column if not exists shared_id text;
alter table public.medicines add column if not exists sort_order integer;
update public.medicines set shared_id = 'for-her-shona-2026' where shared_id is null;
update public.medicines set sort_order = 0 where sort_order is null;

create table if not exists public.medication_logs (
  id uuid primary key default gen_random_uuid(),
  shared_id text not null default 'for-her-shona-2026',
  medicine_id uuid not null references public.medicines(id) on delete cascade,
  taken_at timestamptz not null default now(),
  date date not null default current_date,
  created_at timestamptz not null default now(),
  unique (shared_id, medicine_id, date)
);

alter table public.medication_logs add column if not exists shared_id text;
update public.medication_logs set shared_id = 'for-her-shona-2026' where shared_id is null;

create table if not exists public.daily_moods (
  id uuid primary key default gen_random_uuid(),
  shared_id text not null default 'for-her-shona-2026',
  date date not null,
  mood text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shared_id, date)
);

create table if not exists public.streaks (
  id uuid primary key default gen_random_uuid(),
  shared_id text not null unique,
  current_streak integer not null default 0,
  longest_streak integer not null default 0,
  total_completed_days integer not null default 0,
  last_completed_date date,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.garden (
  id uuid primary key default gen_random_uuid(),
  shared_id text not null unique,
  growth_points integer not null default 0,
  current_level integer not null default 1,
  flowers_count integer not null default 0,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- RLS
alter table public.medicines enable row level security;
alter table public.medication_logs enable row level security;
alter table public.daily_moods enable row level security;
alter table public.streaks enable row level security;
alter table public.garden enable row level security;

-- Remove/recreate app policies so they are predictable.
drop policy if exists medicines_select on public.medicines;
drop policy if exists medicines_insert on public.medicines;
drop policy if exists medicines_update on public.medicines;
drop policy if exists medicines_delete on public.medicines;
drop policy if exists medication_logs_select on public.medication_logs;
drop policy if exists medication_logs_insert on public.medication_logs;
drop policy if exists medication_logs_update on public.medication_logs;
drop policy if exists medication_logs_delete on public.medication_logs;
drop policy if exists daily_moods_select on public.daily_moods;
drop policy if exists daily_moods_insert on public.daily_moods;
drop policy if exists daily_moods_update on public.daily_moods;
drop policy if exists daily_moods_delete on public.daily_moods;
drop policy if exists streaks_select on public.streaks;
drop policy if exists streaks_insert on public.streaks;
drop policy if exists streaks_update on public.streaks;
drop policy if exists streaks_delete on public.streaks;
drop policy if exists garden_select on public.garden;
drop policy if exists garden_insert on public.garden;
drop policy if exists garden_update on public.garden;
drop policy if exists garden_delete on public.garden;

create policy medicines_select on public.medicines for select to anon using (shared_id = 'for-her-shona-2026');
create policy medicines_insert on public.medicines for insert to anon with check (shared_id = 'for-her-shona-2026');
create policy medicines_update on public.medicines for update to anon using (shared_id = 'for-her-shona-2026') with check (shared_id = 'for-her-shona-2026');
create policy medicines_delete on public.medicines for delete to anon using (shared_id = 'for-her-shona-2026');

create policy medication_logs_select on public.medication_logs for select to anon using (shared_id = 'for-her-shona-2026');
create policy medication_logs_insert on public.medication_logs for insert to anon with check (shared_id = 'for-her-shona-2026');
create policy medication_logs_update on public.medication_logs for update to anon using (shared_id = 'for-her-shona-2026') with check (shared_id = 'for-her-shona-2026');
create policy medication_logs_delete on public.medication_logs for delete to anon using (shared_id = 'for-her-shona-2026');

create policy daily_moods_select on public.daily_moods for select to anon using (shared_id = 'for-her-shona-2026');
create policy daily_moods_insert on public.daily_moods for insert to anon with check (shared_id = 'for-her-shona-2026');
create policy daily_moods_update on public.daily_moods for update to anon using (shared_id = 'for-her-shona-2026') with check (shared_id = 'for-her-shona-2026');
create policy daily_moods_delete on public.daily_moods for delete to anon using (shared_id = 'for-her-shona-2026');

create policy streaks_select on public.streaks for select to anon using (shared_id = 'for-her-shona-2026');
create policy streaks_insert on public.streaks for insert to anon with check (shared_id = 'for-her-shona-2026');
create policy streaks_update on public.streaks for update to anon using (shared_id = 'for-her-shona-2026') with check (shared_id = 'for-her-shona-2026');
create policy streaks_delete on public.streaks for delete to anon using (shared_id = 'for-her-shona-2026');

create policy garden_select on public.garden for select to anon using (shared_id = 'for-her-shona-2026');
create policy garden_insert on public.garden for insert to anon with check (shared_id = 'for-her-shona-2026');
create policy garden_update on public.garden for update to anon using (shared_id = 'for-her-shona-2026') with check (shared_id = 'for-her-shona-2026');
create policy garden_delete on public.garden for delete to anon using (shared_id = 'for-her-shona-2026');

grant select, insert, update, delete on public.medicines to anon;
grant select, insert, update, delete on public.medication_logs to anon;
grant select, insert, update, delete on public.daily_moods to anon;
grant select, insert, update, delete on public.streaks to anon;
grant select, insert, update, delete on public.garden to anon;
