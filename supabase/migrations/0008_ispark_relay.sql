-- İSPARK aktarımı sunucuda çalışamıyor: İBB servisi (api.ibb.gov.tr, data.ibb.gov.tr) Supabase'den (Mumbai) ve
-- Vercel'den (Frankfurt) gelen bağlantıya yanıt vermedi; aynı anda google.com 200 döndü (11 Aralık 2026).
-- İSPARK yenilemesi Türkiye'deki bir bilgisayardan yapılır (npm run basla → ispark:surekli). jobs.ispark_* fonksiyonları
-- Türkiye'de bir sunucu bulunursa diye kalır; zamanlayıcılar kapatılır. Simülasyon (sim-tick) sunucuda çalışmaya devam eder.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobname) from cron.job where jobname in ('ispark-fetch', 'ispark-collect');
  end if;
end $$;
