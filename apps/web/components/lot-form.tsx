"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { VEHICLE_LABELS, VEHICLE_TYPES, type OccupancySource } from "@parknet/core";
import { apiKeys, createKey, explain, formatDay, revokeKey, saveLot, type ApiKey, type Capacity, type Lot } from "@/lib/db";
import type { Place } from "./place-picker";
import { field, h2, Note, primary, quiet } from "./ui";

const PlacePicker = dynamic(() => import("./place-picker"), { ssr: false });

export function LotForm({ lot, user, onSaved }: { lot?: Lot; user: string; onSaved: (id: string) => void }) {
  const [place, setPlace] = useState<Place>(lot ?? { lat: 41.0605, lng: 28.9872 });
  const [placed, setPlaced] = useState(!!lot);
  const [always, setAlways] = useState(!lot?.opens_at);
  const [address, setAddress] = useState(lot?.address ?? "");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; good?: boolean }>({ text: "" });

  async function find() {
    setNote({ text: "" });
    try {
      // Nominatim kuralı: yazarken değil, yalnızca düğmeye basınca tek istek
      const p = new URLSearchParams({ q: address, format: "json", limit: "1", countrycodes: "tr", viewbox: "27.9,41.6,29.95,40.75", bounded: "1" });
      const r = await fetch(`https://nominatim.openstreetmap.org/search?${p}`, { signal: AbortSignal.timeout(10_000) });
      const [hit] = await r.json();
      if (!hit) return setNote({ text: "Adres bulunamadı. İğneyi haritada elle yerleştir." });
      setPlace({ lat: Number(hit.lat), lng: Number(hit.lon) });
      setPlaced(true);
    } catch {
      setNote({ text: "Adres aranamadı. İğneyi haritada elle yerleştir." });
    }
  }
  async function submit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const num = (k: string) => Number(String(f.get(k) ?? "").replace(",", ".")) || 0;
    const caps: Capacity[] = VEHICLE_TYPES.map((type) => ({
      type, capacity: num(`${type}.capacity`), walk_in_reserved: num(`${type}.walk`), hourly_kurus: f.get(`${type}.price`) ? Math.round(num(`${type}.price`) * 100) : null,
    })).filter((c) => c.capacity > 0 || lot?.lot_capacities.some((x) => x.type === c.type));
    if (!caps.some((c) => c.capacity > 0)) return setNote({ text: "En az bir araç tipi için kapasite gir." });
    const tight = caps.find((c) => c.walk_in_reserved > c.capacity);
    if (tight) return setNote({ text: `${VEHICLE_LABELS[tight.type]}: rezervasyonsuz gelenlere ayrılan yer kapasiteden fazla olamaz.` });
    if (!placed) return setNote({ text: "Otoparkın yerini haritada işaretle." });
    if (!always && String(f.get("opens")) >= String(f.get("closes"))) return setNote({ text: "Kapanış saati açılıştan sonra olmalı." });
    setBusy(true);
    setNote({ text: "" });
    try {
      const id = await saveLot(lot?.id ?? null, user, {
        name: String(f.get("name")).trim(), address: address.trim(), opens_at: always ? null : String(f.get("opens")), closes_at: always ? null : String(f.get("closes")),
        max_height_cm: num("height") || null, grace_minutes: num("grace"), cancel_before_minutes: num("cancel"),
      }, { lat: place.lat, lng: place.lng }, caps);
      setNote({ text: "Kaydedildi.", good: true });
      onSaved(id);
    } catch (err) {
      setNote({ text: explain(err) });
    }
    setBusy(false);
  }

  const small = "h-12 w-full min-w-0 border border-cizgi bg-yuzey px-2 text-base font-semibold";
  return (
    <div className="max-w-2xl">
      <form onSubmit={submit} className="grid gap-8">
        <section className="grid gap-4 text-sm">
          <label>Otoparkın adı<input className={field} name="name" defaultValue={lot?.name} minLength={2} maxLength={160} required /></label>
          <div className="flex items-end gap-2">
            <label className="min-w-0 flex-1">Adres<input className={field} value={address} onChange={(e) => setAddress(e.target.value)} maxLength={300} required /></label>
            {!lot && <button type="button" className={quiet} disabled={!address.trim()} onClick={find}>Haritada bul</button>}
          </div>
          {!lot && (
            <div>
              <PlacePicker value={place} onChange={(p) => { setPlace(p); setPlaced(true); }} />
              <p className="mt-2 text-soluk">İğneyi otoparkın girişine sürükle. Gönderdikten sonra yeri değiştirilemez.</p>
            </div>
          )}
        </section>

        <section>
          <h2 className={h2}>Araç tipleri</h2>
          <p className="mt-1 text-sm text-soluk">Almadığın araç tipini boş bırak. Rezervasyonsuz sütunu, kapıdan gelenler için ayırdığın yerdir.</p>
          <div className="mt-3 grid grid-cols-[minmax(5.5rem,1fr)_repeat(3,minmax(0,1fr))] items-center gap-2 text-sm">
            <span /><span>Kapasite</span><span className="truncate">Rezervasyonsuz</span><span>Saati (TL)</span>
            {VEHICLE_TYPES.map((t) => {
              const c = lot?.lot_capacities.find((x) => x.type === t);
              const L = VEHICLE_LABELS[t];
              return [
                <b key={t}>{L}</b>,
                <input key={`${t}c`} aria-label={`${L} kapasitesi`} className={small} name={`${t}.capacity`} type="number" min={0} max={10000} defaultValue={c?.capacity || ""} />,
                <input key={`${t}w`} aria-label={`${L}: rezervasyonsuz gelenlere ayrılan`} className={small} name={`${t}.walk`} type="number" min={0} max={10000} defaultValue={c?.walk_in_reserved || ""} />,
                <input key={`${t}p`} aria-label={`${L} saatlik ücreti`} className={small} name={`${t}.price`} type="number" min={0} max={10000} step="0.01" defaultValue={c?.hourly_kurus != null ? c.hourly_kurus / 100 : ""} />,
              ];
            })}
          </div>
          <p className="mt-2 text-sm text-soluk">Ücreti boş olan araç tipinde rezervasyon alınmaz.</p>
        </section>

        <section className="grid gap-4 text-sm sm:grid-cols-2">
          <h2 className={`${h2} sm:col-span-2`}>Kurallar</h2>
          <label className="flex h-12 items-center gap-3 text-base font-semibold sm:col-span-2"><input type="checkbox" className="size-5 accent-epoksi" checked={always} onChange={(e) => setAlways(e.target.checked)} /> 24 saat açık</label>
          {!always && (
            <>
              <label>Açılış<input className={field} name="opens" type="time" defaultValue={lot?.opens_at?.slice(0, 5) ?? "08:00"} required /></label>
              <label>Kapanış<input className={field} name="closes" type="time" defaultValue={lot?.closes_at?.slice(0, 5) ?? "22:00"} required /></label>
            </>
          )}
          <label className="sm:col-span-2">Yükseklik sınırı (cm), yoksa boş bırak<input className={field} name="height" type="number" min={100} max={600} defaultValue={lot?.max_height_cm ?? ""} /></label>
          <label>Geç kalana yer kaç dakika tutulsun?<input className={field} name="grace" type="number" min={0} max={180} defaultValue={lot?.grace_minutes ?? 15} required /></label>
          <label>İptal, gelişten kaç dakika önce kapansın?<input className={field} name="cancel" type="number" min={0} max={1440} defaultValue={lot?.cancel_before_minutes ?? 30} required /></label>
        </section>
        <div className="grid gap-3"><Note good={note.good}>{note.text}</Note><button className={`${primary} sm:justify-self-start`} disabled={busy}>{lot ? "Değişiklikleri kaydet" : "Onaya gönder"}</button></div>
      </form>
      {lot && <Keys lot={lot.id} />}
    </div>
  );
}

function Keys({ lot }: { lot: string }) {
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [fresh, setFresh] = useState("");
  const [asking, setAsking] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => {
    apiKeys(lot).then(setKeys, (e) => setNote(explain(e)));
  }, [lot]);
  const act = async (f: () => Promise<unknown>) => {
    setNote("");
    try {
      await f();
      setKeys(await apiKeys(lot));
    } catch (e) {
      setNote(explain(e));
    }
  };
  const add = (s: OccupancySource) => act(async () => setFresh(await createKey(lot, s)));
  return (
    <section className="mt-10 border-t border-cizgi pt-6">
      <h2 className={h2}>Otomatik sayım</h2>
      <p className="mt-1 text-sm text-soluk">Bariyer, sensör ya da kamera sistemin boş yer sayısını bu anahtarla gönderir.</p>
      {fresh && <div className="mt-4 bg-yuzey p-4"><p className="text-sm font-semibold">Anahtarı şimdi kopyala, bir daha gösterilmez:</p><code className="mt-2 block break-all select-all">{fresh}</code></div>}
      <ul className="mt-3 divide-y divide-cizgi">
        {keys.map((k) => (
          <li key={k.id} className="flex items-center justify-between gap-4 py-2 text-sm">
            <span><b>{k.source === "camera" ? "Kamera" : "Bariyer ya da sensör"}</b> <span className="text-soluk">{k.prefix}…, {formatDay(k.created_at)}</span></span>
            {asking === k.id ? <button type="button" className="h-11 font-bold text-dolu underline" onClick={() => act(() => revokeKey(k.id))}>Evet, iptal et</button>
              : <button type="button" className="h-11 font-semibold underline" onClick={() => setAsking(k.id)}>Anahtarı iptal et</button>}
          </li>
        ))}
      </ul>
      <Note>{note}</Note>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={quiet} onClick={() => add("automatic")}>Bariyer anahtarı oluştur</button>
        <button type="button" className={quiet} onClick={() => add("camera")}>Kamera anahtarı oluştur</button>
      </div>
    </section>
  );
}
