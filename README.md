# ParkNet

İstanbul için otopark ağı. Sürücü araç tipine uygun boş yer arar, rezervasyon yapar ve arabasını nereye park ettiğini bulur. Otopark sahibi kapasite, fiyat ve boş yer sayısını yönetir; yönetici yeni otoparkları onaylar. Her boş yer sayısı, ne kadar güvenilir olduğuyla birlikte gösterilir.

CE494 Bitirme Projesi, Altınbaş Üniversitesi Bilgisayar Mühendisliği. Ertuğrul Likos, danışman Dr. Sefer Kurnaz. Rapor: [`ParkNet_CE494_Report.pdf`](ParkNet_CE494_Report.pdf).

## Bağlantılar

| | |
| --- | --- |
| Tanıtım sayfası | https://parknet.likosertugrul.com |
| Sürücü uygulaması (web) | https://parknet-app.likosertugrul.com |
| Otopark sahibi ve yönetici paneli | https://parknet.likosertugrul.com/panel |
| Android uygulaması (APK) | [Releases](../../releases/latest) |

Sahip panelinde hesap açılabilir. Eklenen otopark, yönetici onayladıktan sonra sürücülere görünür.

## Veriler hakkında

- **Simülasyon otoparkları** ("Simülasyon …" adlı altı otopark) gerçek değildir. Sayıları veritabanında her dakika çalışan bir görev değiştirir (`supabase/migrations/0007_server_jobs.sql`).
- **İSPARK otoparkları** İBB Açık Veri Portalı'ndan gelir (salt okunur, rezervasyon yok). İBB servisi yurt dışındaki sunuculara yanıt vermediği için veri Türkiye'deki bir bilgisayardan aktarılır. Aktarım çalışmıyorsa bu otoparklar "güncel veri yok" görünür; uygulama eski sayıyı göstermez.
- Henüz yapılmayanlar (raporda "Future Advice"): çevrim içi ödeme ve kamerayla boş yer sayımı. Kamera kaynağı veri modelinde ve güven seviyesinde vardır; simülasyonda kamera gibi davranan otoparklar bunu gösterir.

## Yapı

```
apps/driver/          sürücü uygulaması: Next.js (statik) + Capacitor, Android
  android/…/parknet/  park yerini kendiliğinden kaydeden yerel eklenti (Kotlin)
apps/web/             tanıtım sayfası ve sahip/yönetici paneli (Next.js)
packages/core/        saf iş mantığı: güven seviyesi, fiyat, araç tipleri, İSPARK kuralları
packages/ui/          ortak renkler ve bileşenler
supabase/migrations/  şema, RLS, rezervasyon ve doluluk fonksiyonları, zamanlanmış görevler
supabase/tests/       migration'ların testleri (PGlite)
simulator/            yerel simülatör (sunucudaki görevin denemesi)
scripts/              İSPARK aktarımı, ölçüm betikleri, migration
docs/olcum/           raporda kullanılan ölçümlerin ham çıktıları
```

Teknoloji: TypeScript, Next.js 16, Tailwind v4, MapLibre GL + OpenStreetMap, Supabase (PostgreSQL + PostGIS, Auth, Realtime, RLS, pg_cron), Capacitor 9.

## Çalıştırma

Node 22.18 veya üstü gerekir (betikler TypeScript'i doğrudan çalıştırır).

```bash
npm install
cp .env.example .env.local   # Supabase bilgilerini doldur
npm run db:migrate           # şemayı veritabanına uygula
npm run basla                # panel (3200), sürücü sayfası (3201) ve İSPARK aktarımı
```

Supabase ayarlı değilse sürücü uygulaması İSPARK verisini doğrudan İBB'den okur.

| Komut | Ne yapar |
| --- | --- |
| `npm test` | iş mantığı ve migration testleri |
| `npm run typecheck` · `npm run lint` · `npm run build` | denetim ve derleme |
| `npm run android` | sürücü uygulamasını derler, Android projesine aktarır |
| `npm run olc:rezervasyon` | aynı yere eşzamanlı rezervasyon ölçümü (gerçek veritabanı) |
| `npm run olc:doluluk` | doluluk hatası ölçümü (simülasyon) |
| `npm run olc:ispark` | İSPARK verisinin anlık durumu |

## Veri kaynakları

Harita: © OpenStreetMap katkıcıları, OpenFreeMap. Otopark verisi: İBB Açık Veri Portalı, İSPARK.
