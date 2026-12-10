-- Kapı: görevlinin QR okutması ya da plaka yazması. Yetkiyi check_in / check_out denetler.
create function public.gate(p_lot uuid, p_out boolean, p_code uuid default null, p_plate text default null)
returns json language plpgsql security definer set search_path = '' as $$
declare r public.reservations; o public.lot_occupancy; fee int; s uuid; plate_in text := upper(regexp_replace(p_plate, '\s', '', 'g'));
begin
  if not public.owns_lot(p_lot) then raise exception 'forbidden'; end if;
  if p_out then
    select * into r from public.reservations where lot_id = p_lot and status = 'checked_in'
      and (entry_code = p_code or plate = plate_in) limit 1 for update;
    if not found then raise exception 'not_parked'; end if;
    fee := public.check_out(p_lot, r.entry_code);
  else
    s := public.check_in(p_lot, p_code, plate_in);
    select x.* into r from public.reservations x join public.parking_sessions y on y.reservation_id = x.id where y.id = s;
  end if;
  -- Elle sayılan otoparkta aracı kimse ayrıca saymaz. Ölçüm zamanı korunur: bu, sayımı tazelemez.
  select * into o from public.lot_occupancy where lot_id = p_lot and type = r.type;
  if o.source = 'manual' then
    perform public.record_occupancy(p_lot, r.type, 'manual', null, case when p_out then 1 else -1 end, o.measured_at);
  end if;
  return json_build_object('plate', r.plate, 'type', r.type, 'ends_at', upper(r.during), 'fee_kurus', fee, 'counted', coalesce(o.source = 'manual', false));
end $$;

-- Otopark anahtarı: bariyer, sensör ya da kamera doluluğu bununla gönderir. Anahtar yalnızca oluşturulurken görünür.
create function public.create_lot_key(p_lot uuid, p_source public.occupancy_source) returns text
language plpgsql security definer set search_path = '' as $$
declare k text := 'pn_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not public.owns_lot(p_lot) then raise exception 'forbidden'; end if;
  insert into public.lot_api_keys (lot_id, source, key_hash, prefix)
    values (p_lot, p_source, encode(sha256(convert_to(k, 'UTF8')), 'hex'), left(k, 9));
  return k;
end $$;
create function public.revoke_lot_key(p_key uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.lot_api_keys set revoked_at = now() where id = p_key and revoked_at is null and public.owns_lot(lot_id);
  if not found then raise exception 'forbidden'; end if;
end $$;

-- Sayı (free) ya da fark (delta) gönderilir; ikisi de yoksa "sistem ayakta" bildirimidir.
create function public.ingest(
  p_key text, p_type public.vehicle_type default null, p_free int default null, p_delta int default null,
  p_measured_at timestamptz default now(), p_event_id text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare k public.lot_api_keys;
begin
  select * into k from public.lot_api_keys where key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex') and revoked_at is null;
  if not found then raise exception 'bad_key'; end if;
  if p_free is null and p_delta is null then
    perform public.record_heartbeat(k.lot_id, k.source);
  else
    perform public.record_occupancy(k.lot_id, p_type, k.source, p_free, p_delta, p_measured_at, p_event_id);
  end if;
end $$;

revoke execute on function public.gate(uuid, boolean, uuid, text), public.create_lot_key(uuid, public.occupancy_source), public.revoke_lot_key(uuid),
  public.ingest(text, public.vehicle_type, int, int, timestamptz, text) from public, anon, authenticated;
grant execute on function public.gate(uuid, boolean, uuid, text), public.create_lot_key(uuid, public.occupancy_source), public.revoke_lot_key(uuid) to authenticated;
grant execute on function public.ingest(text, public.vehicle_type, int, int, timestamptz, text) to anon, authenticated;
