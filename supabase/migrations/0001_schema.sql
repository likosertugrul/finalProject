-- ParkNet şeması. Yetkiler tablo tablo, açıkça verilir; varsayılan olarak hiçbir şey açık değildir.
create schema if not exists extensions;
create extension if not exists postgis with schema extensions;
alter default privileges in schema public revoke execute on functions from public;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
grant usage on schema public, extensions to anon, authenticated, service_role;

create type public.vehicle_type as enum ('motorcycle', 'car', 'van', 'truck');
create type public.occupancy_source as enum ('automatic', 'camera', 'manual', 'ispark');
create type public.lot_status as enum ('pending', 'approved', 'rejected');
create type public.reservation_status as enum ('booked', 'checked_in', 'completed', 'cancelled', 'no_show');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (length(full_name) <= 120),
  created_at timestamptz not null default now()
);
create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);
create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type public.vehicle_type not null,
  plate text not null check (plate ~ '^[0-9]{2}[A-Z]{1,3}[0-9]{2,5}$'),
  height_cm int check (height_cm between 50 and 500),
  created_at timestamptz not null default now(),
  unique (user_id, plate)
);

create table public.lots (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users (id) on delete set null,
  name text not null check (length(name) between 2 and 160),
  address text not null default '',
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  geo extensions.geography(point, 4326) generated always as
    (extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography) stored,
  opens_at time, -- ikisi de boşsa 24 saat açık
  closes_at time,
  max_height_cm int check (max_height_cm between 100 and 600),
  grace_minutes int not null default 15 check (grace_minutes between 0 and 180),
  cancel_before_minutes int not null default 30 check (cancel_before_minutes between 0 and 1440),
  status public.lot_status not null default 'pending',
  is_simulated boolean not null default false,
  ispark_id int unique,
  tariff text,
  created_at timestamptz not null default now(),
  check ((opens_at is null) = (closes_at is null)),
  check (opens_at is null or opens_at < closes_at)
);
create index lots_geo on public.lots using gist (geo);
create index lots_owner on public.lots (owner_id);

create table public.lot_capacities (
  lot_id uuid not null references public.lots (id) on delete cascade,
  type public.vehicle_type not null,
  capacity int not null check (capacity >= 0),
  walk_in_reserved int not null default 0 check (walk_in_reserved >= 0),
  hourly_kurus int check (hourly_kurus >= 0),
  primary key (lot_id, type),
  check (walk_in_reserved <= capacity)
);

create table public.lot_occupancy (
  lot_id uuid not null,
  type public.vehicle_type not null,
  free int not null check (free >= 0),
  source public.occupancy_source not null,
  measured_at timestamptz, -- boş: kaynak sayı veriyor ama ölçüm zamanı yok → güncel veri sayılmaz
  heartbeat_at timestamptz,
  reset_at timestamptz, -- son mutlak sayım
  primary key (lot_id, type),
  foreign key (lot_id, type) references public.lot_capacities (lot_id, type) on delete cascade
);
create table public.occupancy_events (
  id bigint generated always as identity primary key,
  lot_id uuid not null references public.lots (id) on delete cascade,
  type public.vehicle_type not null,
  source public.occupancy_source not null,
  free int,
  delta int,
  event_id text,
  measured_at timestamptz not null,
  received_at timestamptz not null default now(),
  check ((free is null) <> (delta is null)),
  unique (lot_id, event_id)
);
create table public.lot_api_keys (
  id uuid primary key default gen_random_uuid(),
  lot_id uuid not null references public.lots (id) on delete cascade,
  source public.occupancy_source not null check (source in ('automatic', 'camera')),
  key_hash text not null unique, -- sha256; anahtarın kendisi saklanmaz
  prefix text not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  vehicle_id uuid not null references public.vehicles (id) on delete cascade,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  daily_limit_minutes int not null default 240 check (daily_limit_minutes > 0),
  price_kurus int not null check (price_kurus >= 0),
  check (ends_at > starts_at)
);
create table public.payout_rates (
  lot_id uuid primary key references public.lots (id) on delete cascade,
  hourly_kurus int not null check (hourly_kurus >= 0)
);

create table public.reservations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  lot_id uuid not null,
  type public.vehicle_type not null,
  vehicle_id uuid references public.vehicles (id) on delete set null,
  plate text not null,
  during tstzrange not null check (not isempty(during) and not lower_inf(during) and not upper_inf(during)),
  status public.reservation_status not null default 'booked',
  price_kurus int not null check (price_kurus >= 0),
  entry_code uuid not null unique default gen_random_uuid(),
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  unique (user_id, idempotency_key),
  foreign key (lot_id, type) references public.lot_capacities (lot_id, type)
);
create index reservations_live on public.reservations using gist (during) where status in ('booked', 'checked_in');
create index reservations_lot on public.reservations (lot_id, type, status);
create index reservations_user on public.reservations (user_id);

create table public.parking_sessions (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null unique references public.reservations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  lot_id uuid not null references public.lots (id),
  membership_id uuid references public.memberships (id),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  fee_kurus int,
  check (ended_at is null or ended_at >= started_at)
);
-- Üyelikte aynı anda tek aktif park (§3.6): kural veritabanında
create unique index one_active_member_session on public.parking_sessions (membership_id)
  where ended_at is null and membership_id is not null;

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid references public.parking_sessions (id),
  membership_id uuid references public.memberships (id),
  provider text not null default 'demo',
  provider_ref text,
  amount_kurus int not null check (amount_kurus >= 0),
  created_at timestamptz not null default now(),
  unique (provider, provider_ref)
);

create table public.parked_locations (
  id uuid primary key, -- cihazda üretilir: tekrar gönderim çift kayıt yapmaz
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  accuracy_m real,
  trigger text not null check (trigger in ('bluetooth', 'activity', 'manual')),
  floor text check (length(floor) <= 20),
  space text check (length(space) <= 20),
  parked_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index parked_user on public.parked_locations (user_id, parked_at desc);

-- RLS ---------------------------------------------------------------------------------------
create function public.is_admin() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.admins where user_id = (select auth.uid())) $$;
create function public.owns_lot(p_lot uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.lots where id = p_lot and owner_id = (select auth.uid())) $$;
create function public.lot_visible(p_lot uuid) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.lots where id = p_lot
     and (status = 'approved' or owner_id = (select auth.uid()))) or public.is_admin() $$;
grant execute on function public.is_admin(), public.owns_lot(uuid), public.lot_visible(uuid) to anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['profiles','admins','vehicles','lots','lot_capacities','lot_occupancy','occupancy_events',
    'lot_api_keys','memberships','payout_rates','reservations','parking_sessions','payments','parked_locations'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

grant select, insert, update on public.profiles to authenticated;
create policy own on public.profiles to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
grant select, insert, delete on public.vehicles to authenticated;
create policy own on public.vehicles to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.parked_locations to authenticated;
create policy own on public.parked_locations to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Sahip durumunu, İSPARK kimliğini ve simülasyon işaretini değiştiremez: sütun bazında yetki
grant select on public.lots to anon, authenticated;
grant insert (owner_id, name, address, lat, lng, opens_at, closes_at, max_height_cm, grace_minutes, cancel_before_minutes),
      update (name, address, opens_at, closes_at, max_height_cm, grace_minutes, cancel_before_minutes)
  on public.lots to authenticated;
create policy see on public.lots for select to anon, authenticated
  using (status = 'approved' or owner_id = (select auth.uid()) or (select public.is_admin()));
create policy add on public.lots for insert to authenticated with check (owner_id = (select auth.uid()));
create policy edit on public.lots for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

grant select on public.lot_capacities, public.lot_occupancy to anon, authenticated;
grant insert, update on public.lot_capacities to authenticated;
create policy see on public.lot_capacities for select to anon, authenticated using (public.lot_visible(lot_id));
create policy add on public.lot_capacities for insert to authenticated with check (public.owns_lot(lot_id));
create policy edit on public.lot_capacities for update to authenticated using (public.owns_lot(lot_id)) with check (public.owns_lot(lot_id));
create policy see on public.lot_occupancy for select to anon, authenticated using (public.lot_visible(lot_id));

grant select on public.occupancy_events, public.payout_rates, public.parking_sessions, public.memberships, public.payments to authenticated;
grant select (id, lot_id, source, prefix, created_at, revoked_at) on public.lot_api_keys to authenticated;
create policy owner on public.occupancy_events for select to authenticated using (public.owns_lot(lot_id) or (select public.is_admin()));
create policy owner on public.payout_rates for select to authenticated using (public.owns_lot(lot_id) or (select public.is_admin()));
create policy owner on public.lot_api_keys for select to authenticated using (public.owns_lot(lot_id));
create policy see on public.parking_sessions for select to authenticated using (user_id = (select auth.uid()) or public.owns_lot(lot_id));
create policy own on public.memberships for select to authenticated using (user_id = (select auth.uid()));
create policy own on public.payments for select to authenticated using (user_id = (select auth.uid()));

-- entry_code (QR) sütununu kimse doğrudan okuyamaz; sürücü kendi kodunu my_entry_code() ile alır.
grant select (id, user_id, lot_id, type, vehicle_id, plate, during, status, price_kurus, created_at) on public.reservations to authenticated;
create policy see on public.reservations for select to authenticated using (user_id = (select auth.uid()) or public.owns_lot(lot_id));
