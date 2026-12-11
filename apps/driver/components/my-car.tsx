"use client";
import { Bluetooth, Footprints, Navigation } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { primary } from "./account";
import { APK_URL, getParked, isAndroid, Park, parkHere, setParked, type Device, type Parked } from "@/lib/parked";

const TRIGGER = { bluetooth: "Araç Bluetooth'u kapanınca kaydedildi", activity: "Araçtan inip yürüyünce kaydedildi", manual: "Sen kaydettin" };
const when = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
const field = "mt-1 h-12 w-full border border-cizgi bg-yuzey px-3 text-lg font-bold";

export function MyCar({ active }: { active: boolean }) {
  const [parked, setLocal] = useState<Parked | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);

  // Kayıt uygulama arkadayken yapılmış olabilir: sekme açılınca ve uygulamaya dönünce yeniden oku
  useEffect(() => {
    if (!active) return;
    const read = () => {
      if (!document.hidden) void getParked().then(setLocal, () => setNote("Park kaydı okunamadı."));
    };
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [active]);

  async function save() {
    setBusy(true);
    setNote("");
    try {
      setLocal(await parkHere());
      setConfirming(false);
    } catch {
      setNote("Konumun alınamadı. Konum iznini açıp yeniden dene.");
    }
    setBusy(false);
  }
  async function patch(p: Partial<Parked>) {
    if (!parked) return;
    const next = { ...parked, ...p };
    setLocal(next);
    await setParked(next).catch(() => setNote("Değişiklik kaydedilemedi."));
  }

  return (
    <main className="h-full overflow-y-auto">
      <div className="mx-auto max-w-lg p-5">
        <h1 className="text-2xl font-extrabold">Arabam</h1>
        {parked ? (
          <>
            <div className="mt-5 border-8 border-b-0 border-epoksi px-5 pt-5 pb-2">
              <p className="font-stencil text-5xl leading-tight break-words text-epoksi">
                {[parked.floor, parked.space].filter(Boolean).join(" · ") || "P"}
              </p>
              <p className="mt-3 font-bold">{when.format(parked.parkedAt)}</p>
              <p className="text-sm text-soluk">{TRIGGER[parked.trigger]}</p>
              {parked.accuracyM !== null && <p className="text-sm text-soluk">Yaklaşık {Math.round(parked.accuracyM)} m doğrulukla</p>}
            </div>
            <a className={`${primary} mt-5`} target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${parked.lat},${parked.lng}`}>
              <Navigation size={18} /> Arabama götür
            </a>
            <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
              <label>Kat<input className={field} maxLength={20} placeholder="B2" value={parked.floor} onChange={(e) => patch({ floor: e.target.value })} /></label>
              <label>Yer numarası<input className={field} maxLength={20} placeholder="14" value={parked.space} onChange={(e) => patch({ space: e.target.value })} /></label>
            </div>
            {confirming ? (
              <div className="mt-5 grid gap-2">
                <p className="text-sm">Şu anki kayıt silinecek.</p>
                <button type="button" className="h-12 border border-cizgi font-semibold" disabled={busy} onClick={save}>{busy ? "Konum alınıyor…" : "Yeni yeri kaydet"}</button>
                <button type="button" className="h-12 border border-cizgi font-semibold text-dolu" onClick={async () => { await setParked(null); setLocal(null); setConfirming(false); }}>Kaydı sil</button>
                <button type="button" className="h-12 font-semibold" onClick={() => setConfirming(false)}>Vazgeç</button>
              </div>
            ) : (
              <button type="button" className="mt-4 h-12 w-full font-semibold underline" onClick={() => setConfirming(true)}>Kaydı değiştir ya da sil</button>
            )}
          </>
        ) : (
          <>
            <p className="mt-3">Kayıtlı park yerin yok. Arabanın yanındayken kaydet, dönüşte seni oraya götürelim.</p>
            <button type="button" className={`${primary} mt-5`} disabled={busy} onClick={save}>{busy ? "Konum alınıyor…" : "Park ettim"}</button>
          </>
        )}
        <p role="status" className="mt-3 text-sm font-semibold text-dolu">{note}</p>
        {active && <AutoSave />}
      </div>
    </main>
  );
}

function AutoSave() {
  const [s, setS] = useState<{ carName: string | null; activityOn: boolean; background: boolean } | null>(null);
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [note, setNote] = useState("");
  const android = isAndroid();
  const refresh = useCallback(async () => setS(await Park.status()), []);
  useEffect(() => {
    if (android) void Park.status().then(setS);
  }, [android]);

  if (!android)
    return <p className="mt-6 border-t border-cizgi pt-5 text-sm text-soluk">Park yerini kendiliğinden kaydetme yalnızca <a href={APK_URL} download className="font-bold text-epoksi underline underline-offset-4">Android uygulamasında</a> var. Burada “Park ettim” ile kaydedebilirsin; kayıt bu tarayıcıda kalır.</p>;

  // Android, arka plan iznini ancak normal konum izninden sonra ve ayrı sorar
  async function locationOk() {
    for (const permission of ["location", "background"] as const)
      if (!(await Park.ensure({ permission })).granted) {
        setNote("Uygulama kapalıyken kaydedebilmek için konum iznini “Her zaman izin ver” yap: Ayarlar → Uygulamalar → ParkNet → İzinler.");
        return false;
      }
    await Park.ensure({ permission: "notifications" }); // reddedilse de kayıt çalışır
    return true;
  }
  const guard = (f: () => Promise<void>) => async () => {
    setNote("");
    try {
      await f();
      await refresh();
    } catch {
      setNote("Ayar değiştirilemedi. Yeniden dene.");
    }
  };
  const pick = guard(async () => {
    if (!(await Park.ensure({ permission: "bluetooth" })).granted) return setNote("Arabanı seçebilmek için yakındaki cihazlar iznini aç.");
    setDevices((await Park.pairedDevices()).devices);
  });
  const choose = (d: Device) => guard(async () => {
    if (!(await locationOk())) return;
    await Park.setCar(d);
    setDevices(null);
  });
  const toggle = guard(async () => {
    if (s?.activityOn) return void (await Park.setActivity({ on: false }));
    if (!(await locationOk())) return;
    if (!(await Park.ensure({ permission: "activity" })).granted) return setNote("Yürümeye başladığını anlamak için fiziksel aktivite iznini aç.");
    if (!(await Park.setActivity({ on: true })).on) setNote("Hareket algılama bu telefonda açılamadı.");
  });

  const row = "flex min-h-14 w-full items-center gap-3 border-b border-cizgi py-3 text-left";
  return (
    <section className="mt-6 border-t border-cizgi pt-5">
      <h2 className="text-lg font-extrabold">Kendiliğinden kaydet</h2>
      <p className="mt-1 text-sm text-soluk">Konumun yalnızca park ettiğinde alınır ve bu telefonda kalır.</p>
      <button type="button" className={row} onClick={pick}>
        <Bluetooth size={20} className="shrink-0" />
        <span className="flex-1"><b className="block">Arabanın Bluetooth&apos;u</b><span className="text-sm text-soluk">{s?.carName ? `${s.carName} bağlantısı kopunca kaydeder` : "Arabanı seç"}</span></span>
      </button>
      {devices && (
        <ul className="bg-yuzey px-4">
          {devices.map((d) => <li key={d.address}><button type="button" className={row} onClick={choose(d)}>{d.name}</button></li>)}
          {!devices.length && <li className="py-3 text-sm">Eşleşmiş cihaz yok. Bluetooth&apos;u aç ve arabanı telefonun ayarlarından eşleştir.</li>}
          {s?.carName && <li><button type="button" className={`${row} text-dolu`} onClick={guard(async () => { await Park.setCar({}); setDevices(null); })}>Bluetooth ile kaydetmeyi kapat</button></li>}
        </ul>
      )}
      <button type="button" role="switch" aria-checked={!!s?.activityOn} className={row} onClick={toggle}>
        <Footprints size={20} className="shrink-0" />
        <span className="flex-1"><b className="block">Araçtan inince</b><span className="text-sm text-soluk">Yürümeye başladığını algılar</span></span>
        <b>{s?.activityOn ? "Açık" : "Kapalı"}</b>
      </button>
      {s && !s.background && (s.carName || s.activityOn) && <p className="mt-3 text-sm font-semibold text-dolu">Konum izni kapalı: uygulama arkadayken park yerin kaydedilmez.</p>}
      <p role="status" className="mt-3 text-sm font-semibold">{note}</p>
    </section>
  );
}
