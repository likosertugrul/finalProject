-- Tek doluluk alım yolu. Mutlak sayım (free) ya da giriş-çıkış farkı (delta) alır.
create function public.record_occupancy(
  p_lot uuid, p_type public.vehicle_type, p_source public.occupancy_source,
  p_free int, p_delta int, p_measured_at timestamptz, p_event_id text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare cap int; cur public.lot_occupancy; fresh bigint;
begin
  if (p_free is null) = (p_delta is null) then raise exception 'free_or_delta'; end if;
  if p_measured_at is null or p_measured_at > now() + interval '1 minute' then raise exception 'bad_time'; end if;
  select capacity into cap from public.lot_capacities where lot_id = p_lot and type = p_type for update;
  if not found then raise exception 'type_not_accepted'; end if;
  if p_free < 0 or p_free > cap then raise exception 'bad_free'; end if;

  insert into public.occupancy_events (lot_id, type, source, free, delta, measured_at, event_id)
    values (p_lot, p_type, p_source, p_free, p_delta, p_measured_at, p_event_id)
    on conflict (lot_id, event_id) do nothing returning id into fresh;
  if fresh is null then return; end if; -- aynı olay tekrar geldi

  select * into cur from public.lot_occupancy where lot_id = p_lot and type = p_type;
  if p_free is not null then
    if cur.measured_at is not null and p_measured_at < cur.measured_at then return; end if;
    insert into public.lot_occupancy values (p_lot, p_type, p_free, p_source, p_measured_at, p_measured_at, p_measured_at)
      on conflict (lot_id, type) do update set free = excluded.free, source = excluded.source,
        measured_at = excluded.measured_at, heartbeat_at = excluded.heartbeat_at, reset_at = excluded.reset_at;
  else
    if cur.lot_id is null then raise exception 'count_first'; end if; -- fark için önce bir başlangıç sayımı gerekir
    if p_measured_at < cur.reset_at then return; end if;              -- son sayım bunu zaten içeriyor
    update public.lot_occupancy set free = least(cap, greatest(0, free + p_delta)), source = p_source,
        measured_at = greatest(measured_at, p_measured_at), heartbeat_at = greatest(heartbeat_at, p_measured_at)
      where lot_id = p_lot and type = p_type;
  end if;
end $$;

create function public.record_heartbeat(p_lot uuid, p_source public.occupancy_source) returns void
language sql security definer set search_path = '' as
$$ update public.lot_occupancy set heartbeat_at = now() where lot_id = p_lot and source = p_source $$;

create function public.owner_set_occupancy(p_lot uuid, p_type public.vehicle_type, p_free int, p_delta int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.owns_lot(p_lot) then raise exception 'forbidden'; end if;
  if p_delta is not null and p_delta not in (-1, 1) then raise exception 'bad_delta'; end if;
  perform public.record_occupancy(p_lot, p_type, 'manual', p_free, p_delta, now());
end $$;

create function public.nearby_lots(
  p_lat double precision, p_lng double precision, p_type public.vehicle_type,
  p_height_cm int default null, p_radius_m int default 3000
) returns table (
  id uuid, name text, address text, lat double precision, lng double precision, distance_m double precision,
  opens_at time, closes_at time, max_height_cm int, is_simulated boolean, is_ispark boolean, tariff text,
  capacity int, hourly_kurus int, free int, held int, source public.occupancy_source,
  measured_at timestamptz, heartbeat_at timestamptz
) language sql stable security definer set search_path = '' as $$
  with p as (select extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography as g)
  select l.id, l.name, l.address, l.lat, l.lng, extensions.st_distance(l.geo, p.g), l.opens_at, l.closes_at,
    l.max_height_cm, l.is_simulated, l.ispark_id is not null, l.tariff, c.capacity, c.hourly_kurus, o.free,
    -- yolda olan rezervasyonlar: araç henüz gelmediği için sayaç onu boş görüyor
    (select count(*)::int from public.reservations r where r.lot_id = l.id and r.type = c.type and r.status = 'booked'
       and r.during && tstzrange(now(), now() + interval '30 minutes')
       and now() <= lower(r.during) + make_interval(mins => l.grace_minutes)),
    o.source, o.measured_at, o.heartbeat_at
  from p, public.lots l
  join public.lot_capacities c on c.lot_id = l.id and c.type = p_type and c.capacity > 0
  left join public.lot_occupancy o on o.lot_id = l.id and o.type = c.type
  where l.status = 'approved'
    and extensions.st_dwithin(l.geo, p.g, least(greatest(p_radius_m, 100), 50000))
    and (p_height_cm is null or l.max_height_cm is null or p_height_cm <= l.max_height_cm)
  order by 6 limit 300
$$;

-- Yalnızca sunucu çağırır (service_role); p_user, API'de doğrulanmış oturumdan gelir.
create function public.create_reservation(
  p_user uuid, p_lot uuid, p_vehicle uuid, p_from timestamptz, p_to timestamptz, p_key uuid
) returns public.reservations language plpgsql security definer set search_path = '' as $$
declare v public.vehicles; l public.lots; c public.lot_capacities; r public.reservations; w tstzrange; peak int; f timestamp; t timestamp;
begin
  select * into v from public.vehicles where id = p_vehicle and user_id = p_user;
  if not found then raise exception 'vehicle_not_found'; end if;
  select * into l from public.lots where id = p_lot and status = 'approved' and ispark_id is null;
  if not found then raise exception 'lot_not_bookable'; end if;
  if l.max_height_cm is not null and v.height_cm > l.max_height_cm then raise exception 'too_tall'; end if;

  -- Bu satır kilidi, aynı otopark ve araç tipi için bütün istekleri sıraya sokar.
  select * into c from public.lot_capacities where lot_id = p_lot and type = v.type for update;
  if not found then raise exception 'type_not_accepted'; end if;

  select * into r from public.reservations where user_id = p_user and idempotency_key = p_key;
  if found then return r; end if;

  if p_from < now() - interval '5 minutes' or p_from > now() + interval '30 days'
    or p_to < p_from + interval '15 minutes' or p_to > p_from + interval '24 hours' then raise exception 'bad_time'; end if;
  f := p_from at time zone 'Europe/Istanbul'; t := p_to at time zone 'Europe/Istanbul';
  if l.opens_at is not null and (f::date <> t::date or f::time < l.opens_at or t::time > l.closes_at) then
    raise exception 'lot_closed'; end if;
  if c.hourly_kurus is null then raise exception 'lot_not_bookable'; end if;

  w := tstzrange(p_from, p_to);
  -- En yüksek eşzamanlı doluluk: yalnızca pencere başında ve içerideki başlangıçlarda artabilir.
  with live as (
    select case when x.status = 'checked_in' and upper(x.during) < now() + interval '30 minutes'
             then tstzrange(lower(x.during), now() + interval '30 minutes') -- süresini aşmış, hâlâ içeride
             else x.during end as d
    from public.reservations x
    where x.lot_id = p_lot and x.type = v.type and (x.status = 'checked_in'
      -- toleransı dolmuş olan, zamanlanmış iş henüz çalışmasa da yer tutmaz
      or x.status = 'booked' and now() <= lower(x.during) + make_interval(mins => l.grace_minutes))
  ), hit as (select d from live where d && w),
  points as (select p_from as at union select lower(d) from hit where lower(d) > p_from)
  select coalesce(max(n), 0) into peak from (select count(hit.d) as n from points left join hit on hit.d @> points.at group by points.at) s;
  if peak >= c.capacity - c.walk_in_reserved then raise exception 'full'; end if;

  insert into public.reservations (user_id, lot_id, type, vehicle_id, plate, during, price_kurus, idempotency_key)
    values (p_user, p_lot, v.type, v.id, v.plate, w,
      ceil(extract(epoch from p_to - p_from) / 3600)::int * c.hourly_kurus, p_key)
    returning * into r;
  return r;
end $$;

create function public.my_entry_code(p_reservation uuid) returns uuid language sql stable security definer set search_path = '' as
$$ select entry_code from public.reservations where id = p_reservation and user_id = (select auth.uid()) and status in ('booked', 'checked_in') $$;

create function public.cancel_reservation(p_reservation uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.reservations r set status = 'cancelled' from public.lots l
    where r.id = p_reservation and r.user_id = (select auth.uid()) and r.status = 'booked' and l.id = r.lot_id
      and now() <= lower(r.during) - make_interval(mins => l.cancel_before_minutes);
  if not found then raise exception 'cannot_cancel'; end if;
end $$;

-- Giriş: QR kodu ya da plaka. Otoparkın sahibi ya da (plaka okuyucu için) sunucu çağırır.
create function public.check_in(p_lot uuid, p_code uuid default null, p_plate text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare r public.reservations; m uuid; s uuid;
begin
  if not (public.owns_lot(p_lot) or coalesce(auth.role(), '') = 'service_role') then raise exception 'forbidden'; end if;
  if (p_code is null) = (p_plate is null) then raise exception 'code_or_plate'; end if;
  select x.* into r from public.reservations x join public.lots l on l.id = x.lot_id
    where x.lot_id = p_lot and x.status = 'booked' and (x.entry_code = p_code or x.plate = p_plate)
      and now() >= lower(x.during) - interval '15 minutes' and now() < upper(x.during)
      and now() <= lower(x.during) + make_interval(mins => l.grace_minutes)
    order by lower(x.during) limit 1 for update of x;
  if not found then raise exception 'no_valid_reservation'; end if;
  select id into m from public.memberships where vehicle_id = r.vehicle_id and now() >= starts_at and now() < ends_at
    order by ends_at desc limit 1;
  begin
    insert into public.parking_sessions (reservation_id, user_id, lot_id, membership_id) values (r.id, r.user_id, r.lot_id, m) returning id into s;
  exception when unique_violation then raise exception 'member_already_parked'; end;
  update public.reservations set status = 'checked_in' where id = r.id;
  return s;
end $$;

create function public.check_out(p_lot uuid, p_code uuid default null, p_plate text default null)
returns int language plpgsql security definer set search_path = '' as $$
declare r public.reservations; s public.parking_sessions; rate int; used numeric; mins numeric; lim int; fee int;
begin
  if not (public.owns_lot(p_lot) or coalesce(auth.role(), '') = 'service_role') then raise exception 'forbidden'; end if;
  if (p_code is null) = (p_plate is null) then raise exception 'code_or_plate'; end if;
  select * into r from public.reservations where lot_id = p_lot and status = 'checked_in'
    and (entry_code = p_code or plate = p_plate) limit 1 for update;
  if not found then raise exception 'not_parked'; end if;
  select * into s from public.parking_sessions where reservation_id = r.id for update;
  select hourly_kurus into rate from public.lot_capacities where lot_id = p_lot and type = r.type;
  mins := extract(epoch from now() - s.started_at) / 60;
  if s.membership_id is null then
    fee := greatest(r.price_kurus, ceil(mins / 60)::int * coalesce(rate, 0));
  else
    select daily_limit_minutes into lim from public.memberships where id = s.membership_id;
    select coalesce(sum(extract(epoch from ended_at - started_at) / 60), 0) into used from public.parking_sessions
      where membership_id = s.membership_id and ended_at is not null
        and (started_at at time zone 'Europe/Istanbul')::date = (s.started_at at time zone 'Europe/Istanbul')::date;
    fee := ceil(greatest(0, mins - greatest(0, lim - used)) / 60)::int * coalesce(rate, 0);
  end if;
  update public.parking_sessions set ended_at = now(), fee_kurus = fee where id = s.id;
  update public.reservations set status = 'completed' where id = r.id;
  return fee;
end $$;

create function public.expire_no_shows() returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update public.reservations r set status = 'no_show' from public.lots l
    where l.id = r.lot_id and r.status = 'booked' and now() > lower(r.during) + make_interval(mins => l.grace_minutes);
  get diagnostics n = row_count; return n;
end $$;

create function public.review_lot(p_lot uuid, p_approve boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  update public.lots set status = case when p_approve then 'approved' else 'rejected' end::public.lot_status where id = p_lot;
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
grant execute on function public.is_admin(), public.owns_lot(uuid), public.lot_visible(uuid),
  public.nearby_lots(double precision, double precision, public.vehicle_type, int, int) to anon, authenticated;
grant execute on function public.owner_set_occupancy(uuid, public.vehicle_type, int, int), public.my_entry_code(uuid),
  public.cancel_reservation(uuid), public.check_in(uuid, uuid, text), public.check_out(uuid, uuid, text),
  public.review_lot(uuid, boolean) to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.lot_occupancy, public.reservations;
  end if;
end $$;
