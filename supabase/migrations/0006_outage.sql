-- Otomatik sayım 15 dakikadan uzun kesilirse (THRESHOLDS.automatic.stale) eski sayı fark ya da "ayaktayım"
-- bildirimiyle yeniden canlı olamaz; sistem önce tam sayım gönderir. Bulgu: scripts/olc-doluluk.ts
create or replace function public.record_occupancy(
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
    if p_source = 'automatic' and p_measured_at - coalesce(cur.heartbeat_at, cur.measured_at) > interval '15 minutes' then
      raise exception 'count_first'; end if; -- kesinti sırasında kaçan araçlar bilinmiyor
    update public.lot_occupancy set free = least(cap, greatest(0, free + p_delta)), source = p_source,
        measured_at = greatest(measured_at, p_measured_at), heartbeat_at = greatest(heartbeat_at, p_measured_at)
      where lot_id = p_lot and type = p_type;
  end if;
end $$;

create or replace function public.record_heartbeat(p_lot uuid, p_source public.occupancy_source) returns void
language sql security definer set search_path = '' as
$$ update public.lot_occupancy set heartbeat_at = now() where lot_id = p_lot and source = p_source
     and (p_source <> 'automatic' or coalesce(heartbeat_at, measured_at) > now() - interval '15 minutes') $$;

