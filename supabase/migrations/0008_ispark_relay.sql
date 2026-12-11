-- İBB'nin servisi Supabase sunucusundan (Mumbai) gelen bağlantıya yanıt vermedi (TLS el sıkışması 20 sn'de bitmedi;
-- aynı anda google.com 200 döndü). İstek artık Frankfurt'taki Vercel aktarıcısına gider: apps/web/app/api/ispark/route.ts.
-- Aktarıcı tek yanıtta listeyi ve her otoparkın detayını (updateDate, tariff, address) birlikte döndürür.
create or replace function jobs.ispark_fetch() returns void language plpgsql set search_path = '' as $$
begin
  delete from jobs.ispark_requests where created_at < now() - interval '10 minutes'; -- yanıtı hiç gelmeyenler
  insert into jobs.ispark_requests (id)
    select net.http_get('https://parknet.likosertugrul.com/api/ispark', timeout_milliseconds => 60000);
end $$;

create or replace function jobs.ispark_apply(p jsonb) returns int language plpgsql set search_path = '' as $$
declare e jsonb; n int := 0;
begin
  perform jobs.ispark_apply_list(p);
  for e in select * from jsonb_array_elements(p) loop
    begin
      perform jobs.ispark_apply_detail((e ->> 'parkID')::int, jsonb_build_array(e));
      n := n + 1;
    exception when others then
      raise warning 'ispark_apply %: %', e ->> 'parkID', sqlerrm;
    end;
  end loop;
  return n;
end $$;

create or replace function jobs.ispark_collect() returns void language plpgsql set search_path = '' as $$
declare r record;
begin
  for r in
    select q.id, s.status_code, s.content from jobs.ispark_requests q join net._http_response s on s.id = q.id
  loop
    delete from jobs.ispark_requests where id = r.id;
    continue when r.status_code is distinct from 200;
    begin
      perform jobs.ispark_apply(r.content::jsonb);
    exception when others then
      raise warning 'ispark_collect: %', sqlerrm;
    end;
  end loop;
end $$;

revoke all on all functions in schema jobs from public, anon, authenticated;
