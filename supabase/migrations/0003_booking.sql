-- Sürücü uygulamasının doğrudan çağırdığı rezervasyon. Kimlik istekten değil oturumdan gelir;
-- fiyat, süre ve kapasite create_reservation içinde hesaplanır.
create function public.book(p_lot uuid, p_vehicle uuid, p_from timestamptz, p_to timestamptz, p_key uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); done uuid; n int;
begin
  if u is null then raise exception 'forbidden'; end if;
  if p_from is null or p_to is null or p_key is null or p_to <= p_from then raise exception 'bad_time'; end if;
  -- Aynı kullanıcının paralel istekleri aşağıdaki sınırları aşamasın
  perform pg_advisory_xact_lock(hashtextextended('book:' || u::text, 0));
  select id into done from public.reservations where user_id = u and idempotency_key = p_key;
  if found then return done; end if;

  if exists (select 1 from public.reservations r join public.lots l on l.id = r.lot_id
    where r.user_id = u and r.vehicle_id = p_vehicle and r.during && tstzrange(p_from, p_to)
      and (r.status = 'checked_in' or r.status = 'booked' and now() <= lower(r.during) + make_interval(mins => l.grace_minutes)))
    then raise exception 'vehicle_busy'; end if;
  select count(*) into n from public.reservations r join public.lots l on l.id = r.lot_id
    where r.user_id = u and r.status = 'booked' and now() <= lower(r.during) + make_interval(mins => l.grace_minutes);
  if n >= 5 then raise exception 'too_many'; end if;

  return (public.create_reservation(u, p_lot, p_vehicle, p_from, p_to, p_key)).id;
end $$;

create function public.my_reservations() returns table (
  id uuid, lot_name text, address text, lat double precision, lng double precision, is_simulated boolean,
  type public.vehicle_type, plate text, starts_at timestamptz, ends_at timestamptz, arrive_by timestamptz, cancel_until timestamptz,
  status public.reservation_status, price_kurus int, fee_kurus int, entry_code uuid
) language sql stable security definer set search_path = '' as $$
  select r.id, l.name, l.address, l.lat, l.lng, l.is_simulated, r.type, r.plate, lower(r.during), upper(r.during), x.arrive_by,
    lower(r.during) - make_interval(mins => l.cancel_before_minutes), x.status, r.price_kurus, s.fee_kurus,
    case when x.status in ('booked', 'checked_in') then r.entry_code end
  from public.reservations r
  join public.lots l on l.id = r.lot_id
  left join public.parking_sessions s on s.reservation_id = r.id
  cross join lateral (select least(upper(r.during), lower(r.during) + make_interval(mins => l.grace_minutes)) as arrive_by,
    -- zamanlanmış iş henüz çalışmamış olabilir
    case when r.status = 'booked' and now() > lower(r.during) + make_interval(mins => l.grace_minutes)
      then 'no_show'::public.reservation_status else r.status end as status) x
  where r.user_id = (select auth.uid())
  order by lower(r.during) desc limit 50
$$;

revoke execute on function public.book(uuid, uuid, timestamptz, timestamptz, uuid), public.my_reservations() from public, anon;
grant execute on function public.book(uuid, uuid, timestamptz, timestamptz, uuid), public.my_reservations() to authenticated;

-- Tolerans süresi dolanları dakikada bir kapat (pg_cron yalnızca Supabase'de var, yerel testte yok)
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('expire-no-shows', '* * * * *', 'select public.expire_no_shows()');
  end if;
end $$;
