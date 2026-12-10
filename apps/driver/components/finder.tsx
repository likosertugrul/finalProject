"use client";
import dynamic from "next/dynamic";
import { ArrowLeft, LocateFixed, Navigation, Search } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { assess, confidenceLabel, formatKurus, ISPARK_ATTRIBUTION, VEHICLE_LABELS, VEHICLE_TYPES, type VehicleType } from "@parknet/core";
import { findPlace, formatDistance, loadLots, supabase, type Lot, type Place } from "@/lib/lots";
import { currentPlace } from "@/lib/parked";
import { primary } from "./account";
import { Booking } from "./booking";
import { FreeCount } from "./free-count";

const LotMap = dynamic(() => import("./lot-map"), { ssr: false });
const START: Place = { lat: 41.0605, lng: 28.9872 }; // Şişli

export function Finder({ onBooked }: { onBooked: () => void }) {
  const [center, setCenter] = useState(START);
  const [me, setMe] = useState<Place | null>(null);
  const [type, setType] = useState<VehicleType>("car");
  const [lots, setLots] = useState<Lot[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [note, setNote] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const run = useRef(0);

  const load = useCallback(async () => {
    const id = ++run.current;
    try {
      const next = await loadLots(center, type);
      if (id !== run.current) return; // daha yeni bir arama başladı
      setLots(next);
      setNow(new Date());
      setState("ready");
    } catch {
      if (id === run.current) setState("error"); // eski liste kalır, yaşı ilerlemeye devam eder
    }
  }, [center, type]);

  useEffect(() => {
    const first = setTimeout(load, 250);
    const again = setInterval(load, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(again);
    };
  }, [load]);
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    let t: ReturnType<typeof setTimeout>;
    const ch = client
      .channel("occupancy")
      .on("postgres_changes", { event: "*", schema: "public", table: "lot_occupancy" }, () => {
        clearTimeout(t);
        t = setTimeout(load, 400);
      })
      .subscribe();
    return () => {
      clearTimeout(t);
      void client.removeChannel(ch);
    };
  }, [load]);

  const go = (p: Place) => {
    setSelected(null);
    setCenter(p);
  };
  async function search(form: FormData) {
    const q = String(form.get("q") ?? "").trim();
    if (!q) return;
    setNote("");
    try {
      const p = await findPlace(q);
      if (p) go(p);
      else setNote(`“${q}” İstanbul'da bulunamadı. Semt ya da cadde adı dene.`);
    } catch {
      setNote("Adres aranamadı. Bağlantını kontrol edip yeniden dene.");
    }
  }
  async function locate() {
    setNote("");
    try {
      const p = await currentPlace();
      setMe(p);
      go(p);
    } catch {
      setNote("Konumun alınamadı. Konum iznini aç ya da yukarıdan semt ara.");
    }
  }

  const lot = lots.find((l) => l.id === selected);
  return (
    <main className="grid h-full grid-rows-[minmax(0,1fr)_minmax(0,1fr)] md:grid-cols-[400px_minmax(0,1fr)] md:grid-rows-1">
      <div className="relative min-w-0 md:order-2">
        <LotMap center={center} me={me} lots={lots} now={now} selected={selected} onSelect={setSelected} onMove={setCenter} />
        <div className="absolute inset-x-3 z-10 top-[max(0.75rem,env(safe-area-inset-top))] flex gap-2 md:max-w-md">
          <form action={search} className="flex min-w-0 flex-1 bg-yuzey shadow-md">
            <input name="q" aria-label="Semt ya da adres" placeholder="Nereye gidiyorsun?" enterKeyHint="search" className="h-12 min-w-0 flex-1 bg-transparent px-4 placeholder:text-soluk" />
            <button aria-label="Ara" className="grid size-12 place-items-center"><Search size={20} /></button>
          </form>
          <button type="button" onClick={locate} aria-label="Konumuma git" className="grid size-12 shrink-0 place-items-center bg-yuzey shadow-md"><LocateFixed size={20} /></button>
        </div>
      </div>

      <section aria-label="Otoparklar" className="flex min-h-0 min-w-0 flex-col bg-beton md:order-1">
        <fieldset className="grid shrink-0 grid-cols-4 border-b border-cizgi bg-yuzey">
          <legend className="sr-only">Araç tipi</legend>
          {VEHICLE_TYPES.map((t) => (
            <label key={t} className="relative grid h-12 cursor-pointer place-items-center text-sm font-semibold text-soluk has-checked:bg-epoksi has-checked:text-epoksi-ustu has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-levha">
              <input type="radio" name="type" className="sr-only" checked={type === t} onChange={() => { setSelected(null); setLots([]); setState("loading"); setType(t); }} />
              {VEHICLE_LABELS[t]}
            </label>
          ))}
        </fieldset>
        <p role="status" className="shrink-0 px-4 text-sm empty:hidden [&:not(:empty)]:py-3">
          {note || (state === "error" ? "Otoparklar yenilenemedi. Bir dakika içinde yeniden denenecek." : "")}
        </p>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {lot ? <Detail key={lot.id} lot={lot} type={type} now={now} onBack={() => setSelected(null)} onBooked={() => { setSelected(null); onBooked(); }} /> : (
            <>
              {state === "loading" && <p className="p-4 text-soluk">Yakındaki otoparklar aranıyor…</p>}
              {state === "ready" && !lots.length && (
                <p className="p-4">Bu bölgede {VEHICLE_LABELS[type].toLocaleLowerCase("tr")} kabul eden otopark bulunamadı. Haritayı kaydır ya da başka bir semt ara.</p>
              )}
              <ul>
                {lots.map((l) => {
                  const c = assess(l, now);
                  return (
                    <li key={l.id} className="border-b border-cizgi">
                      <button type="button" onClick={() => setSelected(l.id)} className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-yuzey focus-visible:-outline-offset-3">
                        <FreeCount c={c} className="w-17 shrink-0 text-[26px]" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-bold">{l.name}</span>
                          <span className="flex gap-3 text-sm text-soluk"><span>{formatDistance(l.distanceM)}</span><span>{confidenceLabel(c)}</span></span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {lots.some((l) => l.isIspark) && (
                <p className="p-4 text-xs text-soluk">{ISPARK_ATTRIBUTION.text} <a className="underline" href={ISPARK_ATTRIBUTION.url} target="_blank" rel="noreferrer">Lisans</a></p>
              )}
            </>
          )}
        </div>
      </section>
    </main>
  );
}

function Detail({ lot, type, now, onBack, onBooked }: { lot: Lot; type: VehicleType; now: Date; onBack: () => void; onBooked: () => void }) {
  const [booking, setBooking] = useState(false);
  const bookable = !!supabase && !lot.isIspark && lot.hourlyKurus !== null;
  const c = assess(lot, now);
  const tariff = lot.tariff?.split(";").map((x) => x.split(" : ")).filter((x) => x.length === 2) ?? [];
  if (booking)
    return (
      <article className="p-4">
        <button type="button" onClick={() => setBooking(false)} className="-ml-2 flex h-11 items-center gap-2 px-2 font-semibold"><ArrowLeft size={18} /> Otoparka dön</button>
        <h1 className="mt-1 mb-4 text-xl leading-tight font-extrabold text-balance">{lot.name}</h1>
        <Booking lot={lot} type={type} onBooked={onBooked} />
      </article>
    );
  return (
    <article className="p-4">
      <button type="button" onClick={onBack} className="-ml-2 flex h-11 items-center gap-2 px-2 font-semibold"><ArrowLeft size={18} /> Listeye dön</button>
      <div className="mt-1 flex items-end gap-4">
        <FreeCount c={c} className="shrink-0 text-[60px]" />
        <div className="min-w-0 pb-1">
          <p className="font-bold">{c.free === null ? "Boş yer bilinmiyor" : c.free === 0 ? "Dolu" : "boş yer"}</p>
          <p className="flex flex-wrap gap-x-3 text-sm text-soluk"><span>{confidenceLabel(c)}</span><span>{lot.capacity} araçlık</span></p>
        </div>
      </div>
      <h1 className="mt-4 text-xl leading-tight font-extrabold text-balance">{lot.name}</h1>
      <p className="mt-1 text-sm text-soluk">{lot.address}</p>
      {lot.isSimulated && <p className="mt-2 text-sm font-semibold">Simülasyon otoparkı: gerçek bir yer değildir.</p>}
      {bookable && <button type="button" className={`${primary} mt-4`} onClick={() => setBooking(true)}>Yer ayır</button>}
      <a href={`https://www.google.com/maps/dir/?api=1&destination=${lot.lat},${lot.lng}`} target="_blank" rel="noreferrer" className={bookable ? "mt-2 flex h-13 items-center justify-center gap-2 border-2 border-epoksi font-bold text-epoksi" : `${primary} mt-4`}><Navigation size={18} /> Yol tarifi al</a>
      <dl className="mt-4 divide-y divide-cizgi text-sm [&>div]:flex [&>div]:justify-between [&>div]:gap-4 [&>div]:py-2.5 [&_dd]:text-right [&_dd]:font-semibold">
        <div><dt>Uzaklık</dt><dd>{formatDistance(lot.distanceM)}</dd></div>
        <div><dt>Açık olduğu saatler</dt><dd>{lot.hours}</dd></div>
        {lot.maxHeightCm && <div><dt>Yükseklik sınırı</dt><dd className="bg-levha px-2 text-[#1b2221]">{(lot.maxHeightCm / 100).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} m</dd></div>}
        {lot.hourlyKurus !== null && <div><dt>Saatlik ücret</dt><dd>{formatKurus(lot.hourlyKurus)}</dd></div>}
        {tariff.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v} TL</dd></div>)}
      </dl>
      {lot.isIspark && <p className="mt-3 text-sm text-soluk">Bu otoparkı İSPARK işletiyor. ParkNet üzerinden yer ayrılamaz.</p>}
    </article>
  );
}
