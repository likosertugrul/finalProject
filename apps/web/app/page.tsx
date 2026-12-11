import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { LiveFloor } from "@/components/site/live-floor";
import { APP_URL, loadFloor, type FloorLot } from "@/lib/showcase";

export const revalidate = 60;
export const metadata: Metadata = {
  title: "ParkNet: İstanbul'da boş otopark, ne kadar taze olduğuyla",
  description: "Aracına uygun otoparkı bul, yerini ayır, arabanı nereye bıraktığını unutma. Her boş yer sayısının yanında verinin ne zaman geldiği yazar.",
};

const STEPS = [
  { img: "bul", title: "Bul", text: "Aracının tipini seç. Yakındaki otoparklar boş yer sayısı ve uzaklıkla listelenir." },
  { img: "ayir", title: "Ayır", text: "Saati ve süreyi seç, fiyatı önceden gör. Son yere iki kişi aynı anda basarsa yalnızca biri alır." },
  { img: "gir", title: "Gir", text: "Girişte telefonundaki kodu görevliye göster. İptal ettiğin rezervasyonun kodu geçersiz olur." },
  { img: "arabam", title: "Arabanı bul", text: "Arabanın Bluetooth'u kopunca ya da araçtan inip yürüyünce konum kendiliğinden kaydedilir. Konum yalnızca telefonunda kalır." },
];

const STATES = [
  { level: "live", free: 35, name: "Canlı", text: "Veri az önce geldi. Bariyer ve sensörde 2, kamerada 3, elle girilen sayıda 5 dakikaya kadar." },
  { level: "aging", free: 35, name: "Eskiyor", text: "Üzerinde kaç dakika önce geldiği yazar ve boya soluklaşır. Sayı yol gösterir ama kesin değildir." },
  { level: "unknown", free: null, name: "Güncel veri yok", text: "Sayı gizlenir. Yanlış bir “boş” göstermektense hiç göstermemek daha iyidir." },
] as const;

const OWNER = [
  "Araç girdikçe +1, çıktıkça −1. Sayı kaydıysa baştan gir.",
  "Bariyerin ya da sensörün varsa, otoparkına özel bir anahtarla sayıyı kendisi göndersin.",
  "Rezervasyonlu aracın kodunu telefonunun kamerasıyla okut; giriş ve çıkış saati kaydedilir.",
  "Rezervasyonsuz gelenlere kaç yer ayıracağını, iptal ve bekleme süresini sen belirle.",
];

export default async function Page() {
  let lots: FloorLot[] = [];
  try {
    lots = await loadFloor();
  } catch {
    // Veritabanına ulaşılamazsa şerit boş kalır; sayfa yine açılır.
  }
  const button = "inline-flex min-h-12 items-center px-6 font-bold";

  return (
    <div className="overflow-x-clip">
      <header className="mx-auto flex max-w-6xl items-center gap-6 px-5 py-5">
        <span className="border-4 border-b-0 border-epoksi px-2 pt-1.5 font-stencil text-2xl leading-none text-epoksi">ParkNet</span>
        <nav className="ml-auto hidden gap-6 text-sm font-semibold sm:flex">
          <a href="#nasil" className="hover:underline">Nasıl çalışır</a>
          <a href="#sahipler" className="hover:underline">Otopark sahipleri</a>
          <Link href="/panel" className="hover:underline">Panel girişi</Link>
        </nav>
        <a href={APP_URL} className={`${button} ml-auto bg-epoksi text-epoksi-ustu sm:ml-0`}>Uygulamayı aç</a>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl gap-8 px-5 pt-10 pb-14 lg:grid-cols-[1.35fr_1fr] lg:items-end lg:pt-16">
          <h1 className="text-[clamp(2.4rem,6.4vw,5rem)] leading-[0.98] font-extrabold tracking-[-0.025em] text-balance">
            Boş yer sayısı, ne kadar taze olduğuyla birlikte.
          </h1>
          <div>
            <p className="text-lg leading-relaxed text-pretty">
              ParkNet aracına uygun otoparkı gösterir, yerini önceden ayırır ve arabanı nereye bıraktığını hatırlar. Her sayının yanında verinin ne zaman geldiği yazar; eskimiş sayı hiç gösterilmez.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a href={APP_URL} className={`${button} bg-epoksi text-epoksi-ustu`}>Uygulamayı aç</a>
              <a href="/ParkNet.apk" download className={`${button} border border-epoksi bg-yuzey`}>Android uygulamasını indir</a>
              <Link href="/panel" className={`${button} border border-cizgi bg-yuzey`}>Otoparkını ekle</Link>
            </div>
            <p className="mt-4 text-sm text-soluk">
              Android uygulaması: APK, 5 MB. Park yerini kendiliğinden kaydetme yalnızca bu sürümde çalışır.
            </p>
          </div>
        </section>

        <section className="asfalt" aria-labelledby="simdi">
          <div className="mx-auto max-w-6xl px-5 py-10">
            <h2 id="simdi" className="mb-8 text-sm font-bold tracking-[0.14em] uppercase">
              Şişli çevresi, şu an <span className="font-normal text-soluk normal-case tracking-normal">· otomobil için</span>
            </h2>
            {lots.length ? <LiveFloor initial={lots} at={new Date().toISOString()} /> : <p className="text-soluk">Otopark verisine şu an ulaşılamıyor.</p>}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-20" aria-labelledby="guven">
          <h2 id="guven" className="max-w-2xl text-3xl leading-tight font-extrabold tracking-tight sm:text-4xl">Sayının görünüşü, ona ne kadar güvenebileceğini söyler.</h2>
          <ul className="mt-12 grid gap-10 sm:grid-cols-3">
            {STATES.map((s) => (
              <li key={s.level}>
                <span className="bay text-[72px]" data-level={s.level}><span className="paint" aria-hidden>{s.free ?? ""}</span></span>
                <h3 className="mt-4 text-lg font-extrabold">{s.name}</h3>
                <p className="mt-1 leading-relaxed text-soluk">{s.text}</p>
              </li>
            ))}
          </ul>
          <p className="mt-12 max-w-3xl border-l-4 border-epoksi pl-4 leading-relaxed">
            Sayı dört kaynaktan gelebilir: bariyer ve sensör, kamera, otopark görevlisinin elle girdiği sayı ve İSPARK&apos;ın açık verisi. Hepsi aynı kurallardan geçer; yolda olan rezervasyonlar da hesaba katılır.
          </p>
        </section>

        <section className="border-y border-cizgi bg-yuzey" aria-labelledby="arac">
          <div className="levha-bar" aria-hidden />
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 lg:grid-cols-[1fr_1.2fr] lg:items-center">
            <div>
              <h2 id="arac" className="text-3xl leading-tight font-extrabold tracking-tight sm:text-4xl">Aracına göre, girişin yüksekliğine göre.</h2>
              <p className="mt-4 text-lg leading-relaxed text-soluk">
                Her otoparkın kapasitesi, boş yeri ve fiyatı araç tipine göre ayrı tutulur. Kamyonet ve kamyonda aracının yüksekliğini sorar; girişi alçak olan otoparkı sana göstermez, ayırmana da izin vermez.
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-px border border-cizgi bg-cizgi">
              {[["Motosiklet", "Ayrı kapasite ve fiyat"], ["Otomobil", "Sedan, SUV, hatchback…"], ["Kamyonet", "Yükseklik sorulur"], ["Kamyon", "Yükseklik sorulur"]].map(([t, d]) => (
                <div key={t} className="bg-yuzey p-5">
                  <dt className="text-xl font-extrabold">{t}</dt>
                  <dd className="mt-1 text-sm text-soluk">{d}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="nasil" className="mx-auto max-w-6xl px-5 py-20" aria-labelledby="nasil-baslik">
          <h2 id="nasil-baslik" className="text-3xl font-extrabold tracking-tight sm:text-4xl">Evden çıkıştan dönüşe</h2>
          <ol className="-mx-5 mt-12 flex snap-x gap-8 overflow-x-auto px-5 pb-4 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-12 sm:overflow-visible sm:px-0 lg:grid-cols-4 lg:gap-8">
            {STEPS.map((s, i) => (
              <li key={s.img} className="belir w-60 shrink-0 snap-start sm:w-auto">
                <Image src={`/ekran/${s.img}.webp`} alt="" width={360} height={700} className="w-full max-w-64 rounded-[1.75rem] border-[6px] border-[#0f1110] shadow-lg" />
                <h3 className="mt-6 flex items-baseline gap-3 text-xl font-extrabold">
                  <span className="font-stencil text-epoksi" aria-hidden>{i + 1}</span>{s.title}
                </h3>
                <p className="mt-2 leading-relaxed text-soluk">{s.text}</p>
              </li>
            ))}
          </ol>
          <p className="mt-10 text-sm text-soluk">Ekranlar Android uygulamasından. Aynı uygulama tarayıcıda da açılır; konumun kendiliğinden kaydedilmesi yalnızca Android&apos;de çalışır.</p>
        </section>

        <section id="sahipler" className="bg-epoksi text-epoksi-ustu" aria-labelledby="sahip-baslik">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-20 lg:grid-cols-[1fr_1.3fr]">
            <div>
              <h2 id="sahip-baslik" className="text-3xl leading-tight font-extrabold tracking-tight sm:text-4xl">Otoparkın, boş yeriyle birlikte haritada.</h2>
              <p className="mt-4 text-lg leading-relaxed opacity-85">Büyük ya da küçük, bariyerli ya da bariyersiz. Ekipmanın yoksa sayıyı telefondan girersin.</p>
              <Link href="/panel" className={`${button} mt-8 bg-epoksi-ustu text-epoksi`}>Otoparkını ekle</Link>
              <p className="mt-3 text-sm opacity-75">Yönetici onayından sonra sürücülere görünür.</p>
            </div>
            <ul className="divide-y divide-current/20 border-y border-current/20 text-lg">
              {OWNER.map((t) => <li key={t} className="py-4 leading-relaxed">{t}</li>)}
            </ul>
          </div>
        </section>
      </main>

      <footer className="mx-auto max-w-6xl px-5 py-12 text-sm leading-relaxed text-soluk">
        <p>
          ParkNet, Ertuğrul Likos&apos;un CE494 bitirme projesidir (danışman Dr. Sefer Kurnaz). Uygulama ödeme almaz; ücret otoparkta ödenir. “Simülasyon” etiketli otoparklar gerçek yerler değildir.
        </p>
        <p className="mt-3">
          İSPARK otopark verisi: <a className="underline" href="https://data.ibb.gov.tr/dataset/ispark-otopark-listesi-web-servisi">İBB Açık Veri Portalı</a>,{" "}
          <a className="underline" href="https://data.ibb.gov.tr/license">İBB Açık Veri Lisansı</a>. ParkNet İSPARK ya da İBB ile bağlantılı değildir. Harita verisi © OpenStreetMap katkıcıları.
        </p>
      </footer>
    </div>
  );
}
