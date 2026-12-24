-- PlantPal: Supabase schema. Run once in the SQL editor of a new project.
-- Every table mirrors the app's SQLite table and adds server_updated_at, which the app uses as its pull cursor.
-- Calendar days are text ('YYYY-MM-DD') and yes/no values are 0/1, exactly as in the app.

create table if not exists public.rooms (id uuid not null, name text not null);
create table if not exists public.plant_types (
  id uuid not null, name text not null, scientific_name text, water_days int not null, feed_days int not null, feed_in_winter int not null default 0,
  sunlight text, care_tip text, source text not null default 'user', ai_confidence text, needs_review int not null default 0);
create table if not exists public.plants (
  id uuid not null, name text not null, type_id text not null, size text not null, room_id uuid, position text not null, near_heat int not null default 0,
  last_watered text not null, last_fed text, moist_on text, needs_soil_check int not null default 0, cover_photo_id uuid, identified_as text,
  identification_score real, ai_water_days int, ai_feed_days int, care_suggestions text, care_suggestions_at text,
  health_notes text, health_notes_at text, health_from_ai int not null default 0, archived int not null default 0);
create table if not exists public.plant_photos (id uuid not null, plant_id uuid not null, taken_at text not null, uploaded int not null default 0);
create table if not exists public.care_events (id uuid not null, plant_id uuid not null, kind text not null, event_date text not null, notes text);
create table if not exists public.holidays (
  id uuid not null, start_date text not null, end_date text not null, active int not null default 1, sitter_name text, notes text, prep_done int not null default 0);
create table if not exists public.holiday_advice (id uuid not null, holiday_id uuid not null, plant_id uuid not null, advice text not null);
create table if not exists public.preferences (id uuid not null, hemisphere text not null);

-- The server sets the pull cursor. The last write wins: an update older than the stored row is ignored.
create or replace function public.sync_stamp() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return old;
  end if;
  new.server_updated_at := clock_timestamp();
  return new;
end $$;

-- Every row belongs to one user, and only that user can read or write it.
do $$
declare t text;
begin
  foreach t in array array['rooms','plant_types','plants','plant_photos','care_events','holidays','holiday_advice','preferences'] loop
    execute format('alter table public.%I
      add column if not exists owner_id uuid not null references auth.users(id) on delete cascade,
      add column if not exists created_at timestamptz not null,
      add column if not exists updated_at timestamptz not null,
      add column if not exists deleted_at timestamptz,
      add column if not exists server_updated_at timestamptz not null default now()', t);
    -- The key includes the owner, so nobody can block or touch another account's rows by using the same id.
    if not exists (select 1 from pg_constraint where conrelid = format('public.%I', t)::regclass and contype = 'p') then
      execute format('alter table public.%I add primary key (owner_id, id)', t);
    end if;
    execute format('create index if not exists %I on public.%I (owner_id, server_updated_at)', 'ix_' || t || '_pull', t);
    execute format('drop trigger if exists trg_sync_stamp on public.%I', t);
    execute format('create trigger trg_sync_stamp before insert or update on public.%I for each row execute function public.sync_stamp()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists own_rows on public.%I', t);
    execute format('create policy own_rows on public.%I for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
  end loop;
end $$;
grant usage on schema public to authenticated;

-- Photos: a private bucket with one folder per user.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg']) on conflict (id) do nothing;
drop policy if exists plantpal_photos on storage.objects;
create policy plantpal_photos on storage.objects for all to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
