-- Simülatör ve İSPARK aktarımı sunucuda çalışır; geliştiricinin bilgisayarı kapalıyken de veri taze kalır.
-- jobs şeması API'ye açık değildir (Supabase yalnızca public'i sunar); fonksiyonları pg_cron postgres olarak çağırır.
-- Yerel karşılıkları: simulator/run.ts, scripts/import-ispark.ts. İkisi aynı anda çalışırsa aynı sayıları değiştirir.
create schema if not exists jobs;
revoke all on schema jobs from public;

-- ---------- Simülasyon otoparkları (is_simulated; uygulamada simülasyon diye görünür)
create table jobs.sim_lots (
  lot_id uuid primary key references public.lots (id) on delete cascade,
  source public.occupancy_source not null check (source in ('automatic', 'camera', 'manual'))
);
insert into jobs.sim_lots
  select l.id, v.source::public.occupancy_source from (values
    ('51300000-0000-4000-8000-000000000001', 'automatic'), ('51300000-0000-4000-8000-000000000002', 'camera'),
    ('51300000-0000-4000-8000-000000000003', 'manual'),    ('51300000-0000-4000-8000-000000000004', 'automatic'),
    ('51300000-0000-4000-8000-000000000005', 'automatic'), ('51300000-0000-4000-8000-000000000006', 'camera')
  ) v (id, source) join public.lots l on l.id = v.id::uuid and l.is_simulated;

-- Boşken dolar, doluyken boşalır: yerel simülatörün 10 saniyelik adımı
create function jobs.sim_step(p_free int, p_cap int, p_steps int) returns int language plpgsql as $$
declare n int := p_free;
begin
  for i in 1..p_steps loop
    if random() >= 0.6 then
      n := least(p_cap, greatest(0, n + case when random() < n::float / p_cap + 0.2 then -1 else 1 end));
    end if;
  end loop;
  return n;
end $$;

-- Dakikada bir. Kamera toplam sayı, bariyer fark bildirir; elle güncellenen otoparkta sahip 40 dakikada bir sayar.
create function jobs.sim_tick() returns void language plpgsql set search_path = '' as $$
declare r record; n int;
begin
  for r in
    select s.lot_id, s.source, c.type, c.capacity, o.free, o.source as cur_source, o.measured_at, o.heartbeat_at
    from jobs.sim_lots s join public.lot_capacities c on c.lot_id = s.lot_id
    left join public.lot_occupancy o on o.lot_id = c.lot_id and o.type = c.type
    where c.capacity > 0
  loop
    begin
      if r.free is null then
        perform public.record_occupancy(r.lot_id, r.type, r.source, round(r.capacity * (0.1 + random() * 0.5))::int, null, now());
      elsif r.source = 'manual' then
        -- panelden girilen sayı da manual'dır: 40 dakika dolmadan üzerine yazılmaz
        if r.measured_at < now() - interval '40 minutes' then
          perform public.record_occupancy(r.lot_id, r.type, 'manual', jobs.sim_step(least(r.free, r.capacity), r.capacity, 20), null, now());
        end if;
      else
        n := jobs.sim_step(least(r.free, r.capacity), r.capacity, 6);
        if r.source = 'camera' or r.cur_source is distinct from r.source
           or coalesce(r.heartbeat_at, r.measured_at) < now() - interval '15 minutes' then
          perform public.record_occupancy(r.lot_id, r.type, r.source, n, null, now()); -- tam sayım
        elsif n <> r.free then
          perform public.record_occupancy(r.lot_id, r.type, r.source, null, n - r.free, now());
        end if;
      end if;
    exception when others then
      raise warning 'sim_tick %/%: %', r.lot_id, r.type, sqlerrm; -- bir satırın hatası diğerlerini durdurmasın
    end;
  end loop;
  perform public.record_heartbeat(lot_id, 'automatic') from jobs.sim_lots where source = 'automatic';
end $$;

-- ---------- İSPARK (İBB Açık Veri). Liste isteği → otoparklar; her otopark için detay isteği → ölçüm zamanı.
create table jobs.ispark_list (
  park_id int primary key, empty_capacity int not null, capacity int not null, listed_at timestamptz not null default now()
);
create table jobs.ispark_requests (
  id bigint primary key, park_id int, created_at timestamptz not null default now() -- park_id boşsa liste isteği
);

-- scripts/import-ispark.ts ve packages/core/src/ispark.ts ile aynı kurallar
create function jobs.ispark_is_car_lot(p_name text) returns boolean language sql immutable as
$$ select lower(translate(p_name, 'IİÜÖÇŞĞ', 'ıiüöçşğ')) !~ '(servis|turizm|tır|kamyon|otobüs|minibüs)' $$;
create function jobs.ispark_date(p text) returns timestamptz language sql immutable as $$
  select case when p ~ '^\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}:\d{2}$'
    then (to_timestamp(p, 'DD.MM.YYYY HH24:MI:SS')::timestamp at time zone 'Europe/Istanbul') end $$;

-- Liste yanıtı: otoparkları ve kapasiteleri günceller, detayı istenecek otoparkları döndürür
create function jobs.ispark_apply_list(p jsonb) returns setof int language plpgsql set search_path = '' as $$
begin
  create temp table if not exists ispark_in (park_id int, name text, district text, lat float8, lng float8,
    capacity int, empty_capacity int, opens time, closes time) on commit drop;
  truncate ispark_in;
  insert into ispark_in
    select x."parkID", x."parkName", x.district, x.lat::float8, x.lng::float8, x.capacity, x."emptyCapacity",
      case when h[1] < h[2] then h[1]::time end, case when h[1] < h[2] then h[2]::time end
    from jsonb_to_recordset(p) as x ("parkID" int, "parkName" text, district text, lat text, lng text,
      capacity int, "emptyCapacity" int, "workHours" text)
    left join lateral regexp_match(trim(x."workHours"), '^(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})$') h on true
    where x.capacity > 0 and coalesce(nullif(x.lat, '')::float8, 0) <> 0 and coalesce(nullif(x.lng, '')::float8, 0) <> 0
      and jobs.ispark_is_car_lot(x."parkName");
  insert into public.lots (ispark_id, name, address, lat, lng, opens_at, closes_at, status)
    select park_id, name, district, lat, lng, opens, closes, 'approved' from ispark_in
    on conflict (ispark_id) do update set name = excluded.name, lat = excluded.lat, lng = excluded.lng,
      opens_at = excluded.opens_at, closes_at = excluded.closes_at;
  insert into public.lot_capacities (lot_id, type, capacity)
    select l.id, 'car', i.capacity from ispark_in i join public.lots l on l.ispark_id = i.park_id
    on conflict (lot_id, type) do update set capacity = excluded.capacity;
  insert into jobs.ispark_list (park_id, empty_capacity, capacity)
    select park_id, empty_capacity, capacity from ispark_in
    on conflict (park_id) do update set empty_capacity = excluded.empty_capacity, capacity = excluded.capacity, listed_at = now();
  return query select park_id from ispark_in;
end $$;

-- Detay yanıtı: updateDate boşsa emptyCapacity ölçüm değildir, kaydedilmez
create function jobs.ispark_apply_detail(p_park int, p jsonb) returns void language plpgsql set search_path = '' as $$
declare d jsonb := p -> 0; at timestamptz; li jobs.ispark_list; lot uuid;
begin
  select * into li from jobs.ispark_list where park_id = p_park;
  select id into lot from public.lots where ispark_id = p_park;
  if li is null or lot is null or d is null then return; end if;
  update public.lots set address = coalesce(nullif(d ->> 'address', ''), address), tariff = coalesce(nullif(d ->> 'tariff', ''), tariff)
    where id = lot;
  at := jobs.ispark_date(d ->> 'updateDate');
  if at is not null and li.empty_capacity between 0 and li.capacity then
    perform public.record_occupancy(lot, 'car', 'ispark', li.empty_capacity, null, at, 'ispark:' || (at at time zone 'UTC'));
  end if;
end $$;

-- İki dakikada bir liste isteği (pg_net yanıtı ayrı bir işlemde yazar)
create function jobs.ispark_fetch() returns void language plpgsql set search_path = '' as $$
begin
  delete from jobs.ispark_requests where created_at < now() - interval '10 minutes'; -- yanıtı hiç gelmeyenler
  insert into jobs.ispark_requests (id) select net.http_get('https://api.ibb.gov.tr/ispark/Park', timeout_milliseconds => 20000);
end $$;

-- Dakikada bir: gelen yanıtları işler
create function jobs.ispark_collect() returns void language plpgsql set search_path = '' as $$
declare r record; body jsonb;
begin
  for r in
    select q.id, q.park_id, s.status_code, s.content from jobs.ispark_requests q
    join net._http_response s on s.id = q.id order by q.park_id nulls first
  loop
    delete from jobs.ispark_requests where id = r.id;
    continue when r.status_code is distinct from 200;
    begin
      body := r.content::jsonb;
      if r.park_id is null then
        insert into jobs.ispark_requests (id, park_id)
          select net.http_get('https://api.ibb.gov.tr/ispark/ParkDetay?id=' || p, timeout_milliseconds => 20000), p
          from jobs.ispark_apply_list(body) p;
      else
        perform jobs.ispark_apply_detail(r.park_id, body);
      end if;
    exception when others then
      raise warning 'ispark_collect %: %', coalesce(r.park_id::text, 'liste'), sqlerrm;
    end;
  end loop;
end $$;

-- Simülasyon olayları birikmesin (her dakika ~15 satır); ölçüm betikleri canlı olay geçmişini kullanmaz
create function jobs.cleanup() returns void language sql set search_path = '' as $$
  delete from public.occupancy_events e using jobs.sim_lots s where e.lot_id = s.lot_id and e.received_at < now() - interval '7 days' $$;

revoke all on all tables in schema jobs from public, anon, authenticated;
revoke all on all functions in schema jobs from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
    perform cron.schedule('sim-tick', '* * * * *', 'select jobs.sim_tick()');
    perform cron.schedule('ispark-fetch', '*/2 * * * *', 'select jobs.ispark_fetch()');
    perform cron.schedule('ispark-collect', '* * * * *', 'select jobs.ispark_collect()');
    perform cron.schedule('jobs-cleanup', '17 3 * * *', 'select jobs.cleanup()');
  end if;
end $$;
