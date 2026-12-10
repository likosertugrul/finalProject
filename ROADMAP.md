# ParkNet — Yol Haritası

Kapsam `ParkNet_CE494_First_Draft-5.docx` raporundan gelir (§ = rapor bölümü). Kurallar ve mimari: `CLAUDE.md`.

**Durum (2026-12-10 Perşembe):** uygulama, panel ve ölçümler çalışıyor; rapor `ParkNet_CE494_Report.docx` kopyasında güncellendi, kullanıcı kontrolü bekliyor. **Teslim: 11 Aralık 2026 Cuma.**

## Teslim sprinti

Hedef projenin tamamı; yetişmeyen parça raporda ve sunumda açıkça **prototip** ya da **yapılmadı** diye yazılır. Çalışmayan özellik çalışıyor gibi gösterilmez, yapılmamış ölçüm rapora girmez.

Fazların içeriği aşağıdaki gibi kalır, yapım sırası teslime göre değişir. Her adımın sonunda gösterilebilir bir sürüm bulunur:

1. [x] Kurulum, şema, İSPARK verisi, güven fonksiyonu (Faz 0, 2): Supabase'e uygulandı (bölge: Mumbai, ap-south-1)
2. [x] Sürücü haritası ve araç tipine göre arama (Faz 3): İSPARK (otomobil) + 6 simülasyon otoparkı (bütün tipler)
3. [x] Rezervasyon, QR ve eşzamanlılık testi (Faz 5): sürücü tarafı tarayıcıda denendi; 200 eşzamanlı istekte fazla rezervasyon 0 (`docs/olcum/`). İki web sayfası arasında gerçek rezervasyon, QR'la giriş ve çıkış denendi (kamera görüntüsü taklit). Kullanıcı gerçek telefonla denedi ve çalıştığını söyledi (veritabanında giriş görüldü, gerçek cihazla çıkış ayrıca doğrulanmadı)
4. [x] Sahip paneli: +1 / −1, kapasite, fiyat, QR okutma, otopark anahtarı; yönetici onayı (Faz 4). Yayında: panel https://parknet-panel.likosertugrul.com/panel, sürücü web https://parknet.likosertugrul.com (Vercel, GitHub `main`'den otomatik). Simülatör ve İSPARK yenileme hâlâ bilgisayarda (`npm run basla`)
5. [x] APK, "Park ettim", Bluetooth ile son konum; **araçta gerçek deneme** (Faz 1, 6): APK derlendi; sanal telefonda harita, "Park ettim" ve kapatıp açınca kaydın kalması denendi. Telefona kuruldu. 10 Ara gecesi kullanıcı arabada denedi: Bluetooth, yürüme ve "Park ettim" çalıştı, uygulama kapalıyken (kullanıcının beyanı; ham veri alınmadı, doğruluk ölçülmedi)
6. [ ] Ölçümler (Faz 10): çift rezervasyon, doluluk (simülasyon) ve İSPARK anlık görüntüsü `docs/olcum/`da. Doluluk ölçümü bir hata buldu: uzun kesintiden sonra yanlış sayı yeniden canlı oluyordu; `0006_outage.sql` ile düzeltildi. **Kalan:** son konum (araç denemesi)
7. [ ] Rapor düzeltmeleri ve sonuçlar (Faz 11): `ParkNet_CE494_Report.docx` yazıldı, özgün dosya değişmedi. **Kalan:** kullanıcının okuması, kapaktaki "First Draft" ifadesi, yapay zekâ beyanı kuralı
8. [ ] Kalan süreyle sırayla: üyelik + demo ödeme (Faz 7), kamera (Faz 8), tanıtım sayfası (Faz 9). Tanıtım sayfası yapıldı (11 Ara): `apps/web/app/page.tsx`, gerçek veriyle asfalt şerit; Scrolltide/3dicons/Motion Primitives kullanılmadı

Rapor düzeltmeleri (7) her durumda yapılır; süre azalırsa 8 bırakılır.

> **Öncelik (kullanıcı kararı):** projenin asıl ürünü **mobil uygulama**; web de çalışmaya devam eder. Adım 5'teki APK ve son konum, Android Studio kurulur kurulmaz sıranın önüne geçer. Her sürücü özelliği önce telefonda doğrulanır, sonra web'de bozulmadığı kontrol edilir.

## Kararlar

| Karar | Sonuç |
| --- | --- |
| Teslim | 11 Aralık 2026 Cuma |
| Test cihazı | Android telefon ve Bluetooth'lu araç var |
| İSPARK canlı verisi | **Kapsamda**, salt okunur. Ücretsiz; İBB Açık Veri Lisansı kaynak gösterme ister: uygulamada atıf ve [lisans bağlantısı](https://data.ibb.gov.tr/license) bulunur, İSPARK/İBB logosu ve ortaklık izlenimi kullanılmaz |
| Harita | OpenFreeMap + MapLibre; adres tek ayarda |
| Ödeme | Sprintte demo sağlayıcı; iyzico sandbox vakit kalırsa |
| Renk ve yazı tipi | Sprintte tek yön uygulanır, kullanıcı görüp düzeltir |

### İSPARK verisi zaten açık

Rapor §6, İSPARK verisini "açık arayüz sunulduğunda" yapılacak iş olarak yazıyor. İBB Açık Veri Portalı'nda bu servis **var**. 10 Aralık 2026'da denendi:

- `https://api.ibb.gov.tr/ispark/Park`: 234 otopark; konum, kapasite, boş yer, çalışma saati. Anahtar istemiyor.
- `https://api.ibb.gov.tr/ispark/ParkDetay?id=…`: tarife, adres ve `updateDate`.
- Örneklenen 15 otoparkın 11'inde `updateDate` yaklaşık 1 dakikalıktı. Kalan 4'ünde boştu ve boş yer hep `1` görünüyordu: **bu değer ölçüm değil**, "güncel veri yok" sayılmalı.
- `updateDate` ölçüm anı değil toplu yazma anı olabilir; birkaç günlük kayıtla kontrol edilmeli.
- Araç tipi kırılımı görünmüyor; sayı "otomobil" diye sunulmadan önce servis dokümanı okunmalı.

Projeye katkısı: harita gerçek veriyle dolu olur ve güven seviyesi fikri gerçek, kusurlu bir kaynakta gösterilir. Bu otoparklarda rezervasyon **yoktur**.

## Öncelik

- **Olmazsa olmaz:** harita ve araç tipine göre arama, güven seviyesi, rezervasyon, sahip paneli, son konum, §3.8 ölçümleri.
- **Olmalı:** kamera servisi, üyelik, yönetici paneli, iyzico sandbox.
- **Zaman kalırsa:** tanıtım sayfasının gelişmiş hareketleri, plaka tanıma simülasyonunun görsel arayüzü.

Süre daralırsa kesme sırası: tanıtım sayfası hareketleri → iyzico (yerine demo ödeme) → kamera servisinin canlı akışı (kayıtlı görüntüyle çalışır). Kesilen her şey raporda açıkça yazılır.

## Fazlar

### Faz 0 — Kurulum

- [ ] `git init`, `.gitignore`, npm workspaces iskeleti
- [ ] `apps/web` ve `apps/driver`: Next.js + TypeScript + Tailwind v4 + shadcn (`@motion-primitives`, `@watermelon` kayıtlarıyla)
- [ ] `packages/core` ve `packages/ui`; lint, format, typecheck, test komutları
- [x] Android Studio, Android SDK ve JDK (Java 21'i Gradle kendisi indirir)
- [ ] ParkNet'e ait yeni Supabase projesi + PostGIS (ücretsiz plandaki proje sınırını kontrol et)
- [ ] `.env.example`; `CLAUDE.md`'ye gerçek komutlar

**Bitti sayılır:** iki uygulama da açılıyor, bütün kontroller temiz.

### Faz 1 — Riskli parçaları önce dene

En belirsiz iki konu. Çalışmazsa planı şimdi değiştirmek ucuzdur.

- [ ] Statik export + Capacitor ile telefonda açılan APK
- [ ] WebView içinde MapLibre haritası: gerçek telefonda akıcılık
- [ ] Telefonda Supabase girişi ve oturumun korunması
- [ ] Kotlin eklentisi: araç Bluetooth'u kopunca konumu kaydet (uygulama kapalıyken)
- [ ] Kotlin eklentisi: araçtan yürümeye geçişte konumu kaydet
- [ ] Ekran kapalı ve pil tasarrufu açıkken deneme; sonuçlar `docs/`a

**Bitti sayılır:** telefon cepteyken yapılan gerçek bir park kendiliğinden kaydedildi ya da neden olmadığı ve yedek plan yazıldı.

### Faz 2 — Veri modeli, doluluk ve simülatör (§3.1, §3.3, §3.4, §3.8)

- [ ] Şema (aşağıdaki taslak), PostGIS indeksleri, RLS ve grant'ler
- [ ] RLS testleri: sürücü, sahip, başka sahip, yönetici, anonim
- [ ] Doluluk alım API'si: otoparka özel anahtar, heartbeat, tekrar ve sıra dışı olay koruması
- [ ] Güven fonksiyonu ve testleri (`packages/core`)
- [ ] Yakındaki otoparklar sorgusu: konum, araç tipi, yükseklik, açık/kapalı
- [ ] Simülatör: sanal otoparklar, giriş-çıkış, **gerçek doluluk kaydı**, ayarlanabilir hata ve gecikme; aynı seed aynı sonucu verir
- [ ] Simülasyon verisi işaretli ve tek komutla silinebilir
- [ ] İSPARK içe aktarma: sunucudan zamanlanmış, önbellekli, kaynak ve lisans belirtilerek

**Bitti sayılır:** simülatör çalışırken boş yer sayıları ve güven seviyeleri veritabanında doğru değişiyor.

### Faz 3 — Tasarım dili ve sürücü haritası (§3.3, §3.4)

- [ ] `frontend-design` ile 2-3 görsel yön, kullanıcıyla seçim; Refero'dan harita ve rezervasyon akışı incelemesi
- [ ] Tasarım değişkenleri (açık/koyu), Türkçe karakterli yazı tipleri
- [ ] İmza öğe: güvenine göre görünüşü değişen boş yer sayısı (üç durum)
- [ ] Kayıt, giriş, araç ekleme (tip, plaka, yükseklik)
- [ ] Harita + liste, araç tipi seçimi, adres arama
- [ ] Otopark detayı: fiyat, mesafe, saatler, yükseklik sınırı, kabul edilen araçlar
- [ ] Realtime güncelleme; bağlantı koparsa verinin yaşı görünür
- [ ] Boş, hata, çevrimdışı ve konum izni yok durumları

**Bitti sayılır:** telefonda araç tipi değişince sonuçlar değişiyor, simülatördeki araç girişi haritaya yansıyor.

### Faz 4 — Sahip ve yönetici paneli (§3.1)

- [ ] Otopark ekleme: konum, saatler, yükseklik sınırı, tip bazında kapasite ve fiyat
- [ ] Elle güncelleme: telefonda tek elle +1 / −1 ve sayıyı baştan girme
- [ ] Rezervasyonsuz gelenlere ayrılan yer, iptal ve tolerans süresi
- [ ] Alım API'si anahtarı oluşturma ve iptal etme
- [ ] Yönetici: otopark onay/ret, verisi eskiyen otoparklar listesi
- [ ] Sürücüden sahibe geçiş aynı hesapla

**Bitti sayılır:** yeni otopark eklenip onaylanınca sürücü haritasında çıkıyor.

### Faz 5 — Rezervasyon ve giriş-çıkış (§3.5)

- [ ] `create_reservation` Postgres fonksiyonu: kilit, en yüksek eşzamanlı doluluk, idempotency
- [ ] Eşzamanlılık testi: son yere paralel istekler, tam olarak biri başarılı
- [ ] Sürücü akışı: otopark → araç → zaman → özet → onay
- [ ] QR gösterme; panelden kamerayla okutma, giriş ve çıkış
- [ ] Plaka ile giriş (simüle plaka okuyucu aynı fonksiyonu çağırır)
- [ ] İptal, zamanlanmış `no_show`, süresini aşan araç
- [ ] Aktif park ekranı: kalan süre
- [ ] FCM: rezervasyon onayı ve süre hatırlatması. **Yerine (10 Ara):** telefonda zamanlanan yerel hatırlatma (`lib/notify.ts`): gelişten 15 dk önce, süre bitmeden 10 dk önce; uygulama kapalıyken de gelir, web'de yok. Kullanıcı arabada denedi, çalıştı. Sunucudan push (FCM) yapılmadı

**Bitti sayılır:** iki telefon ya da tarayıcı son yer için yarışıyor, yalnızca biri alıyor, diğeri anlaşılır mesaj görüyor.

### Faz 6 — Son konum (§3.2)

- [ ] Faz 1 eklentisinin ürün hâli: çift kayıt engeli, yeniden başlatma sonrası çalışma
- [ ] Araç Bluetooth'unu seçme ve gerekçeli izin ekranları
- [ ] "Park ettim" düğmesi; kat, yer numarası, fotoğraf
- [ ] Park kaydedildi bildirimi (cihazda yerel, internet gerektirmez)
- [ ] Arabam ekranı: harita, uzaklık, yol tarifi
- [ ] Partner otoparkta rezervasyonla eşleşme; sokakta yakındaki otoparklar
- [ ] Kayıtları silme

**Bitti sayılır:** üç tetikleyici de gerçek telefonda çalışıyor, izinsiz kullanımda elle kayıt sorunsuz.

### Faz 7 — Üyelik ve ödeme (§3.6)

- [ ] Değiştirilebilir ödeme arayüzü: önce demo sağlayıcı, sonra iyzico **sandbox**
- [ ] Kullandıkça öde; sunucuda hesaplanan ücret
- [ ] Aylık üyelik: tek araç, tek aktif park (unique index), günlük sınır ve aşım ücreti
- [ ] Ödeme bildiriminin doğrulanması ve iki kez işlenmemesi
- [ ] Sahip için hakediş raporu
- [ ] Kart bilgisi ParkNet'e hiç gelmez ve saklanmaz

**Bitti sayılır:** üye iki otoparkta park ediyor, aşım ücreti ve iki sahibin hakedişi doğru çıkıyor.

### Faz 8 — Kamera servisi (§2.2, §3.3)

- [ ] Açık otopark veri seti seçimi (adaylar: PKLot, CNRPark+EXT), lisans kontrolü
- [ ] YOLO ile araç tespiti ve tanımlı park yerleriyle eşleştirme
- [ ] Alım API'sine yalnızca sayı gönderme; kare bellekte işlenir, diske yazılmaz
- [ ] Etiketli görüntülerde doğruluk ölçümü (gündüz/gece, hava durumu)
- [ ] Model ve kütüphane lisansının rapora yazılması

**Bitti sayılır:** kayıtlı görüntüden gelen sayı sürücü haritasında "kamera" kaynağıyla görünüyor.

### Faz 9 — Tanıtım sayfası

- [ ] Hero (Supahero), navbar (Navbar Gallery), eylem bölümleri (CTA Gallery), footer (Footer Design)
- [ ] Kaydırmaya bağlı tek anlatım (Scrolltide): ara → ayır → park et → arabanı bul
- [ ] 3dicons ve Motion Primitives; azaltılmış hareket desteği
- [ ] Gerçek ekran görüntüleri; uydurma yorum, kullanıcı sayısı ya da partner logosu yok
- [ ] Öğrenci projesi ve simülasyon notu

### Faz 10 — Değerlendirme (§3.8)

Her ölçüm tek komutla tekrarlanır; ham CSV `docs/olcum/`a yazılır.

| Soru | Yöntem | Ölçüt |
| --- | --- | --- |
| Boş yer sayısı ne kadar doğru? | Simülatörün gerçek doluluğu ile uygulamada görünen; kaynak × güncelleme sıklığı | Ortalama mutlak hata, "boş" denip dolu çıkma oranı, sayısı gizlenen süre |
| Güven seviyesi işe yarıyor mu? | Aynı verinin güven seviyeli ve seviyesiz hâli | Her seviyedeki hata; "canlı" en düşük hatayı vermeli |
| Çift rezervasyon olur mu? | Son yere 10, 50, 100 paralel istek, çok tekrar | Çift kayıt (hedef 0), p50 ve p95 süre |
| Son konum ne kadar yakın? | Bilinen noktalara gerçek park: açık alan ve katlı otopark, üç tetikleyici | Metre cinsinden medyan ve p90 hata, kaçırılan park, yanlış kayıt, gecikme |

- [ ] Ölçüm betikleri ve ham veriler
- [ ] Güven eşiklerinin ayarlanması; **ayar ve son ölçüm farklı simülasyon verisiyle**
- [ ] `dataviz` ile rapora girecek grafikler
- [ ] Başarısız ve beklenmeyen sonuçlar da yazılır

### Faz 11 — Rapor ve sunum

- [ ] "Rapora işlenecekler" listesinin rapora geçirilmesi
- [ ] Sonuçlar bölümü, ekran görüntüleri, güncel mimari şekli
- [ ] Karşılaştırma tablosundaki (Tablo 1) uygulamaların yeniden kontrolü
- [ ] Üniversitenin yapay zekâ kullanım beyanı kuralının kontrolü
- [ ] Demo senaryosu, yedek video ve internetsiz yedek plan
- [ ] İmzalı APK ve kurulum notu

## Veri modeli (taslak)

- `profiles`, `admins` (kullanıcı yazamaz)
- `vehicles`: sahip, tip (`motorcycle | car | van | truck`), plaka, yükseklik
- `lots`: sahip, ad, `geography(Point)`, saatler, yükseklik sınırı, onay durumu, iptal/tolerans süresi, `is_simulated`
- `lot_capacities`: otopark × tip; kapasite, rezervasyonsuz ayrılan yer, fiyat (rezervasyon kilidi bu satırda)
- `lot_api_keys`: yalnızca özet (hash) saklanır
- `occupancy_events`: ham kayıtlar (kaynak, ölçüm ve alınma zamanı)
- `lot_occupancy`: otopark × tip için son durum; Realtime bunu yayınlar
- `reservations`: araç, tip, `tstzrange`, durum, QR anahtarı, idempotency anahtarı, fiyat kopyası
- `parking_sessions`: giriş, çıkış, rezervasyon ya da üyelik bağlantısı
- `memberships`, `payments`, `payout_rates`
- `parked_locations`: konum, doğruluk, tetikleyici, kat, yer, fotoğraf; yalnızca sahibi görür
- `device_tokens`: FCM

## Kapsam dışı (§6)

Gerçek otoparklarla pilot, dinamik fiyat ve optimum yer atama, doluluk tahmini, sokakta boş yer paylaşımı, kapalı alanda konum, elektrikli araç şarjı, iOS, gerçek para. İSPARK verisi raporda bu listedeydi, artık kapsamda.

## Rapora işlenecekler

- [x] **§6, İSPARK açık verisi:** "arayüz açıldığında" ifadesi güncel değil; servis var. §2.4 ve §4.1 de buna göre gözden geçirilmeli.
- [x] **§3.7 ve §5, "native Android app":** Capacitor uygulaması WebView içinde çalışan **hibrit** uygulamadır. Öneri: "a hybrid Android app built with Next.js and Capacitor, with native Kotlin plugins for Bluetooth and activity recognition".
- [x] **§3.7, kamera servisi:** rapor sonucu doğrudan veritabanına yazdırıyor; planda diğer kaynaklarla aynı API'yi kullanıyor. Böylece servis veritabanı anahtarı taşımaz ve §6'daki "yalnızca sayı gönderilir" ilkesi sağlanır.
- [x] **§3.7, Şekil 1, yol tarifi:** OpenStreetMap karoları rota hesaplamaz; yol tarifi telefonun harita uygulamasına devredilir.
- [x] **§3.7, rezervasyon yolu:** rezervasyon Next.js API'sinden değil, uygulamanın çağırdığı PostgreSQL fonksiyonundan geçer; mimari şekli buna göre kontrol edilmeli.
- [x] **§3.7, panel ve doluluk alımı:** panel ve sayaçlar da Next.js API'si yerine veritabanı fonksiyonlarını çağırır (`gate`, `ingest`).
- [x] **§3.5, QR:** kimin okuttuğu belirsiz; planda sürücü gösterir, otopark okutur.
- [x] **Rapor kopyası, bildirimler:** Tablo 1'deki "Online payment and push notifications: Not implemented" satırı ve 3.7'deki FCM cümlesi, yerel hatırlatmalar telefonda denendikten sonra güncellenecek (sunucudan push hâlâ yok).
