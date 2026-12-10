# CLAUDE.md

## Proje

**ParkNet**: İstanbul için otopark ağı. Sürücü boş yer arar, rezervasyon yapar ve arabasını nereye park ettiğini bulur; otopark sahibi kapasite, fiyat ve boş yer sayısını yönetir; yönetici yeni otoparkları onaylar.

CE494 bitirme projesi (Ertuğrul Likos, danışman Dr. Sefer Kurnaz). Kapsamın kaynağı rapor: `ParkNet_CE494_First_Draft-5.docx`. Aşağıdaki "§" işaretleri raporun bölümleridir.

Güncel faz, açık kararlar ve yapılacaklar: **`ROADMAP.md`**. Bir iş bitince maddesini işaretle.

### Projeyi farklı kılan üç şey (§4.1)

Kapsam daralırsa bunlar en son kesilir:

1. **Çok kaynaklı doluluk + güven seviyesi:** her boş yer sayısı ne kadar güvenilir olduğuyla birlikte gösterilir.
2. **Araç tipine göre arama:** motosiklet, otomobil, kamyonet (van), kamyon + yükseklik sınırı.
3. **Ağa bağlı son konum:** park edilen araç kendiliğinden kaydedilir, rezervasyon ve kalan süreyle birlikte görünür.

## Kullanıcıyla çalışma

- **Türkçe** konuş. Arayüz Türkçe, rapor İngilizce, koddaki adlar İngilizce.
- **11 Aralık 2026 teslimine kadar** `ROADMAP.md`'deki "Teslim sprinti" sırası geçerli: faz arasında onay bekleme, yalnızca kullanıcının yapması gereken adımda dur. Teslimden sonra fazlar tek tek ve onayla ilerler.
- Yetişmeyen parça açıkça "prototip" diye adlandırılır.
- Planı körü körüne uygulama: koda geçmeden eksik ve güvenlik açığı ara (özellikle RLS ve sunucu doğrulaması), düzelt, ne düzelttiğini kısaca söyle.
- **Commit ve PR'lara Claude atfı ekleme** (Co-Authored-By, "Generated with" yok). Commit ve push yalnızca istenince.
- Gizli anahtarlar sohbete yazılmaz; kullanıcı `.env.local`'e yapıştırır.
- Dış hesap adımlarında (Supabase, Firebase, iyzico) tıklanacak yerleri sırayla yaz, sonra ayarı test ederek doğrula.
- **Ölçüm sonucu uydurulmaz.** Rapora giren her sayı, depodaki bir betiğin ürettiği ham veriye dayanır. Simülasyon verisi her yerde simülasyon diye adlandırılır.
- Rapor dosyasını istenmeden değiştirme. Kod rapordan ayrılırsa `ROADMAP.md` → "Rapora işlenecekler"e yaz.

## Mimari

| Parça | Teknoloji |
| --- | --- |
| Sürücü uygulaması | Next.js (statik export) + Capacitor, Android |
| Sahip paneli, yönetici paneli, API, tanıtım sayfası | Next.js (sunuculu) |
| Veri | Supabase: PostgreSQL + PostGIS, Auth, Realtime, Storage, RLS |
| Harita | OpenStreetMap verisi, MapLibre GL ile |
| Ödeme / bildirim | iyzico (yalnızca sandbox) / Firebase Cloud Messaging |
| Kamera servisi | Python + YOLO |
| Arayüz | TypeScript, Tailwind v4, shadcn/ui, Motion |

### Klasör yapısı (hedef; Faz 0'da kurulur, npm workspaces)

```
apps/driver/        sürücü uygulaması (output: "export" + android/)
apps/web/           (site) tanıtım · (owner) panel · (admin) · app/api
packages/core/      saf iş mantığı: güven, fiyat, müsaitlik, zaman, tipler
packages/ui/        ortak bileşenler ve tasarım değişkenleri
supabase/migrations/
services/vision/    Python kamera servisi
simulator/          sanal otopark, sürücü ve sensörler
docs/olcum/         değerlendirme betiklerinin ham çıktıları
```

### Öncelik: mobil

- Asıl ürün **Android uygulaması**. Aynı `apps/driver` kodu web'de de yayınlanır ve çalışır kalmalıdır.
- Ortama özel kod `lib/parked.ts` gibi tek bir dosyanın arkasında durur; bileşenler Capacitor eklentisinin varlığını varsaymaz. Web'de olmayan özellik açıkça söylenir (ör. otomatik park kaydı).
- `npm run android`: statik derleme + `cap sync`. Yerel kod: `apps/driver/android/app/src/main/java/com/likosertugrul/parknet/`.

### Sınırlar

- **Sürücü uygulamasında sunucu yoktur.** Statik export'ta Server Action, `cookies()`, `proxy.ts`, `cacheComponents` ve `next/image` optimizasyonu çalışmaz. Dinamik sayfalar `/otopark?id=…` biçimindedir, `/otopark/[id]` değil.
- Sürücü uygulaması doğrudan Supabase ile konuşur: okuma RLS ile, **rezervasyon `book()` veritabanı fonksiyonuyla** (kimlik `auth.uid()`'den; fiyat ve kapasite veritabanında). Böylece telefon web sunucusuna bağlı değildir. Gizli anahtar isteyen işler (iyzico, FCM) `apps/web/app/api`'de yapılır: `Authorization: Bearer <Supabase token>`, Capacitor kaynağı için açık CORS izni.
- Panel (`apps/web/app/panel`) de giriş yapan kişinin yetkisiyle doğrudan Supabase'e bağlanır: kapı `gate()`, sayım `owner_set_occupancy()`, onay `review_lot()`. Bariyer ve kamera `ingest(p_key, …)` çağırır; anahtarı sahip panelden üretir, veritabanında yalnızca özeti durur.
- Ortak renkler ve `.bay`: `packages/ui/theme.css`.
- `service_role`, iyzico ve FCM sunucu anahtarları yalnızca `apps/web` sunucusunda durur. APK'ya giren her şey herkese açık sayılır.
- `packages/core` React, Next ve Supabase import etmez; tarayıcı, sunucu ve simülatör aynı fonksiyonu kullanır.

## Alan kuralları

### Doluluk ve güven (§3.3)

- Bütün kaynaklar (bariyer/plaka/sensör, kamera, elle güncelleme) **tek alım yolundan** geçer: otoparka özel anahtarla API; panelden gelen güncelleme de aynı veritabanı fonksiyonunu çağırır. Her kayıtta `source`, `measured_at`, `received_at` bulunur.
- Güven, `packages/core` içinde **tek saf fonksiyonda** hesaplanır: kaynak türü + verinin yaşı + rezervasyon/giriş-çıkışla tutarlılık. Eşikler tek dosyada durur, Faz 10'da ölçümle ayarlanır.
- Kullanıcıya üç durum gösterilir: **canlı** · **X dk önce güncellendi** · **güncel veri yok**. Üçüncüde **sayı gösterilmez**; sıfır da yazılmaz.
- Otomatik sistemde olay gelmemesi verinin eskidiği anlamına gelmez (gece kimse girip çıkmayabilir). Tazelik için ayrı **heartbeat** gerekir.
- Giriş-çıkış sayımı zamanla kayar; sahip sayıyı sıfırdan girebilmelidir.
- Sayı istemcide eskir: ekran açıkken yaş ilerlemeli, "canlı" yazısı takılı kalmamalı.

- **İSPARK** (`api.ibb.gov.tr/ispark`) dördüncü, salt okunur kaynaktır: rezervasyon yok, atıf zorunlu. `updateDate` boşsa `emptyCapacity` ölçüm değildir, "güncel veri yok" sayılır.

### Araç tipleri (§3.4)

- Kapasite, boş yer ve fiyat **otopark × araç tipi** bazındadır. Toplam sayı sürücüye gösterilmez.
- Sürücü gövde tipi seçer (sedan, SUV, panelvan…); `BODIES` bunu dört ana tipe eşler. Yükseklik yalnızca kamyonet, panelvan ve kamyonda sorulur ve orada zorunludur.
- Yükseklik sınırını aşan araç o otoparkta yer bulamaz; bu kontrol sunucuda da yapılır.

### Rezervasyon (§3.5)

- Müsaitlik ve kayıt **tek veritabanı transaction'ında**, bir Postgres fonksiyonunda yapılır. Fonksiyon önce ilgili otopark × araç tipi satırını `for update` ile kilitler.
- Exclusion constraint burada yetmez: kapasite birden büyüktür. Ölçüt, istenen aralıktaki **en yüksek eşzamanlı** doluluktur; aralığa değen rezervasyonların toplamı değildir.
- Kapasiteden düşülenler: rezervasyonsuz gelenlere ayrılan yerler ve süresini aşmış ama çıkmamış araçlar. Giriş yapmış rezervasyon iki kez sayılmaz.
- Durumlar: `booked → checked_in → completed`, ayrıca `cancelled` ve `no_show`. Tolerans süresi dolunca `no_show` olur ve yer açılır. İptal ve tolerans süresini sahip belirler.
- Ağ tekrarında çift kayıt olmasın diye her istek idempotency anahtarı taşır.
- Fiyatı, süreyi ve uygunluğu sunucu hesaplar; istemciden gelen tutara güvenilmez.
- QR kod tahmin edilemez ve iptalde geçersizdir. Sürücü gösterir, sahip panelden okutur; plaka tanıma aynı giriş fonksiyonunu çağırır.

### Üyelik (§3.6)

- Üyelik tek araca bağlıdır. Aynı anda tek aktif park, koddaki kontrolle değil **kısmi unique index** ile sağlanır.
- Günlük sınırın üstü otoparkın normal tarifesinden ücretlenir.
- Otopark sahibinin hakedişi = üyelerin park süresi × sözleşme ücreti. Gerçek para transferi yoktur, rapor üretilir.

### Son konum (§3.2)

- Üç tetikleyici: araç Bluetooth'unun kopması, aktivite tanıma (araçtan yürümeye geçiş), "Park ettim" düğmesi.
- İlk ikisi WebView'da çalışmaz: **Kotlin ile yazılmış yerel Capacitor eklentisi** gerekir. BLE eklentileri klasik Bluetooth kopmasını karşılamaz. Uygulama kapalıyken de kayıt yapılmalı; kayıt JavaScript'in ayakta olmasına bağlı olamaz.
- Her kayıtta tetikleyici, GPS doğruluğu (m) ve zaman tutulur; §3.8 ölçümü buna dayanır.
- Aynı park için iki tetikleyici çalışırsa tek kayıt oluşur.
- İzinler ihtiyaç anında ve gerekçesiyle istenir. Hiç izin verilmese de elle kayıt çalışır.
- Yol tarifi telefonun harita uygulamasına devredilir; OSM karoları rota hesaplamaz.

### Roller ve gizlilik

- Bir hesap hem sürücü hem sahip olabilir (§3.1): tek değerli `role` alanı kullanma. Sahiplik `lots.owner_id`'den, yöneticilik kullanıcının yazamadığı ayrı tablodan gelir.
- Her tabloda RLS açık. Sahip yalnızca kendi otoparkının verisini görür; sürücünün **son konumunu kimse göremez**, yönetici dahil.
- View'lar `security_invoker` ile açılır (yoksa RLS'i atlar). `security definer` fonksiyonlarda `search_path` sabitlenir ve yetki içeride kontrol edilir.
- Sürekli konum izi tutulmaz, yalnızca park noktası. Fotoğraflardan EXIF/GPS silinir.
- Kamera görüntüsü platforma gönderilmez ve saklanmaz; yalnızca sayı gönderilir (§6, KVKK).

### Zaman ve para

- Veritabanında `timestamptz`, gösterimde `Europe/Istanbul`. Tutarlar kuruş cinsinden tam sayı.

## Tasarım

**Her arayüz işinden önce `frontend-design` skill'ini çağır**, grafik ve gösterge için ayrıca `dataviz`.

### Yön (sprintte tek yön uygulanır, kullanıcı görüp düzeltir)

- Dil otoparkın kendi dünyasından gelir: kat ve sütun kodları (B2 · 14), yer çizgileri, yükseklik levhası, bariyer, park fişi.
- **İmza öğe, boş yer sayısının kendisidir:** görünüşü güvenini anlatır. Canlı veri dolu ve net, eskiyen veri gittikçe zayıf, güncel olmayan veri sayısız. Projenin ana katkısı tek bakışta görünür. Çevresindeki her şey sakin kalır.
- Uygulama araçta ve güneşte kullanılır: yüksek kontrast, büyük dokunma alanı, tek elle erişim, açık ve koyu tema.
- Durum yalnızca renkle anlatılmaz; metin ya da biçim eşlik eder.
- Koyu temada doygun kahverengi ve solid kenarlık kullanma (kullanıcı çamurlu buluyor); nötre yakın sıcak gri ve düşük alfalı beyaz kenarlık kullan.
- Kardeş projelerin kimliğini kopyalama.

### Kaynaklar

| Kaynak | Ne için | ParkNet'te yeri |
| --- | --- | --- |
| [Refero](https://refero.design) | Gerçek ürün ekranları | Harita, rezervasyon akışı, sahip paneli |
| [Motion Primitives](https://motion-primitives.com) | Hareketli bileşenler | `sliding-number` ile değişen boş yer sayısı; `text-effect` yalnızca tanıtım sayfasında |
| [Watermelon UI](https://ui.watermelon.sh) | Hazır bileşen ve panel blokları | Panel ve uygulama içi küçük etkileşimler |
| [3dicons](https://3dicons.co) | Ücretsiz 3D ikonlar | Tanıtım sayfası, ilk açılış, boş durumlar; harita işaretçisinde değil |
| [Supahero](https://supahero.io) | Hero örnekleri | Tanıtım sayfası |
| [Navbar Gallery](https://www.navbar.gallery) | Navbar örnekleri | Tanıtım sayfası |
| [CTA Gallery](https://www.cta.gallery) | Eylem bölümleri | "Uygulamayı indir", "Otoparkını ekle" |
| [Footer Design](https://www.footer.design) | Footer örnekleri | Tanıtım sayfası |
| [Scrolltide](https://scrolltide.com) | Kaydırmaya bağlı animasyon | Tanıtım sayfasında tek bir anlatım anı |

- Galeriler **ilham içindir**: kalıbı al, tasarımı kopyalama.
- Hero galerisinin adresi `supahero.io`; `superhero.io` ilgisiz bir şirkete gidiyor.
- Bileşen ekleme: `npx shadcn@latest add @motion-primitives/<ad>` ya da `@watermelon/<ad>`. `components.json` kayıtları:
  ```json
  "registries": {
    "@motion-primitives": "https://motion-primitives.com/c/{name}.json",
    "@watermelon": "https://ui.watermelon.sh/r/{name}.json"
  }
  ```
- Eklenen kodu oku ve tasarım değişkenlerine uyarla. Dış görsellerin kaynağını ve lisansını yanına yaz.
- 3dicons önizlemeleri beyaz zeminlidir, zemin ayrıca temizlenir (yöntem: `~/Desktop/kuafor/public/3d/KAYNAK.md`).

### Hareket

- Uygulamada hareket yalnızca durum değişimini anlatır (sayı değişti, yer ayrıldı). Gösterişli hareket tanıtım sayfasında kalır.
- İlk görünüm JavaScript animasyonuna bağlı olmaz; `prefers-reduced-motion` her yerde geçerlidir.
- Kaydırma hareketi CSS `animation-timeline` ile, `@supports` içinde.

## Kardeş projelerden alınacaklar

Yazmadan önce `~/Desktop/kuafor` ve `~/Desktop/cicek`'e bak; uygunsa kopyala ve uyarla. Orada yaşanan Next.js 16 ve Supabase tuzakları `~/Desktop/kuafor/CLAUDE.md`'de yazılı.

- `components.json`, `.prettierrc`, `eslint.config.mjs`
- `scripts/db-migrate.mjs` ve grant migration'ı (yeni Supabase projelerinde tablolar API'ye kendiliğinden açılmıyor)
- `core/auth/*` ve `proxy.ts`: yalnızca `apps/web` için; sürücü uygulaması çerezle çalışmaz
- `components/panel/*`, `core/time.ts` (kuafor); fotoğraf hattı, EXIF/GPS silme: `~/Desktop/cicek/core/panel/photos.ts`

O projelerin `.env.local` dosyalarını, anahtarlarını ve Supabase projelerini kullanma.

## Doğrulama

- **`npm run basla`**: panel, sürücü sayfası, simülatör ve İSPARK tek terminalde; kapanan parça yeniden başlar, `.env.local` değişince hepsi yenilenir
- `npm run dev` (web, 3200) · `npm run dev:driver` (sürücü, 3201) · `npm run build` · `npm run typecheck` · `npm run lint`
- `npm test`: iş mantığı + migration'lar yerel Postgres'te (PGlite, tek bağlantı; eşzamanlılığı kanıtlamaz)
- `npm run sim`: simülasyon otoparkları (çalıştığı sürece canlı) · `npm run ispark:surekli`: İSPARK'ı 2 dakikada bir yeniler · `npm run olc:rezervasyon`: gerçek veritabanında eşzamanlılık ölçümü · `npm run olc:doluluk`: doluluk hatası (simülasyon) · `npm run olc:ispark`: İSPARK verisinin anlık durumu
- `npm run db:migrate` · `npm run ispark` (`-- --dene` yazmadan dener)
- Anahtarlar kökteki tek `.env.local`'de. Supabase ayarlı değilse sürücü uygulaması İBB verisini doğrudan okur.
- Next.js kodu yazmadan önce kurulu sürümün dokümanını oku: `node_modules/next/dist/docs/`.
- Uygulanmış migration değiştirilmez, yenisi eklenir.
- Testi zorunlu olanlar: güven fonksiyonu, müsaitlik, fiyat, RLS (başka sahip okuyamaz, anonim yazamaz), son yere eşzamanlı istek.
- Eşzamanlılık testi gerçek Postgres'e karşı, paralel bağlantılarla yapılır; taklit veritabanı bunu kanıtlamaz.
- Arka plan konumu **gerçek telefonda** doğrulanır: ekran kapalı, uygulama kapatılmış, pil tasarrufu açık.
- Arayüz değişikliğinde 390px ve masaüstü ekran görüntüsü al ve gerçekten bak. Sürücü ekranlarını cihazda da dene.
