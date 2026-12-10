"use client";
import { ScanLine } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { assess, confidenceLabel, formatKurus, VEHICLE_LABELS, type VehicleType } from "@parknet/core";
import { bookings, db, explain, formatClock, formatDay, gate, occupancy, setFree, type Booking, type Capacity, type Lot, type Occupancy } from "@/lib/db";
import { field, h2, Note, primary, quiet } from "./ui";
import { Scanner } from "./scanner";

export function Today({ lot }: { lot: Lot }) {
  const [occ, setOcc] = useState<Occupancy[] | null>(null);
  const [list, setList] = useState<Booking[] | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [note, setNote] = useState("");
  const load = useCallback(async () => {
    try {
      const [o, b] = await Promise.all([occupancy(lot.id), bookings(lot.id)]);
      setOcc(o);
      setList(b);
      setNow(new Date());
      setNote("");
    } catch (e) {
      setNote(explain(e));
    }
  }, [lot.id]);
  useEffect(() => {
    const first = setTimeout(load, 0);
    const again = setInterval(load, 30_000);
    const tick = setInterval(() => setNow(new Date()), 15_000);
    let t: ReturnType<typeof setTimeout>;
    const soon = () => {
      clearTimeout(t);
      t = setTimeout(load, 200);
    };
    const filter = `lot_id=eq.${lot.id}`;
    const ch = db.channel(`lot-${lot.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "lot_occupancy", filter }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "reservations", filter }, soon)
      .subscribe();
    return () => {
      clearTimeout(first);
      clearTimeout(t);
      clearInterval(again);
      clearInterval(tick);
      void db.removeChannel(ch);
    };
  }, [lot.id, load]);

  const types = lot.lot_capacities.filter((c) => c.capacity > 0);
  const inside = list?.filter((r) => r.status === "checked_in") ?? [];
  const coming = list?.filter((r) => r.status === "booked") ?? [];
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0">
        <Note>{note}</Note>
        {lot.status === "pending" && <p className="mb-5 bg-levha p-4 font-semibold text-[#1b2221]">Otoparkın onay bekliyor. Onaylanınca sürücülerin haritasında görünür.</p>}
        {lot.status === "rejected" && <p className="mb-5 font-semibold text-dolu">Bu otopark onaylanmadı ve haritada görünmüyor.</p>}
        {!types.length && <p>Henüz araç tipi eklenmemiş. Ayarlar bölümünden kapasiteleri gir.</p>}
        {occ && (
          <ul className="grid border-b border-cizgi sm:grid-cols-2">
            {types.map((c) => <Counter key={c.type} lot={lot.id} cap={c} o={occ.find((o) => o.type === c.type)} now={now} onDone={load} />)}
          </ul>
        )}
        <Rows title="Beklenenler" empty="Bekleyen rezervasyon yok." rows={coming} />
        <Rows title="İçeridekiler" empty="Rezervasyonla giren araç yok." rows={inside} now={now} />
      </div>
      <Gate lot={lot.id} onDone={load} />
    </div>
  );
}

function Counter({ lot, cap, o, now, onDone }: { lot: string; cap: Capacity; o?: Occupancy; now: Date; onDone: () => void }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const c = assess({ capacity: cap.capacity, free: o?.free ?? null, source: o?.source ?? null, measuredAt: o?.measured_at ?? null, heartbeatAt: o?.heartbeat_at }, now);
  async function send(free: number | null, delta: number | null) {
    setBusy(true);
    setNote("");
    try {
      await setFree(lot, cap.type, free, delta);
      setEditing(false);
      onDone();
    } catch (e) {
      setNote(explain(e));
    }
    setBusy(false);
  }
  return (
    <li className="border-t border-cizgi py-5 sm:px-5 sm:odd:pl-0 sm:even:border-l">
      <h2 className={h2}>{VEHICLE_LABELS[cap.type]}</h2>
      <div className="mt-3 flex items-end gap-4">
        <span className="bay shrink-0 text-[64px]" data-level={c.level} data-full={c.free === 0}><span className="paint">{c.free ?? ""}</span></span>
        <p className="text-sm"><b className="block text-base">{c.free === null ? "Sayı gizli" : "boş yer"}</b><span className="block text-soluk">{cap.capacity} araçlık</span><span className="text-soluk">{confidenceLabel(c)}</span></p>
      </div>
      {c.free === null || editing ? (
        <form className="mt-4 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void send(Number(new FormData(e.currentTarget).get("free")), null); }}>
          <label className="flex-1 text-sm">Şu an kaç yer boş?<input className={field} name="free" type="number" inputMode="numeric" min={0} max={cap.capacity} required /></label>
          <button className={primary} disabled={busy}>Kaydet</button>
        </form>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" className={quiet} disabled={busy || o?.free === 0} onClick={() => send(null, -1)}>Araç girdi</button>
            <button type="button" className={quiet} disabled={busy || o?.free === cap.capacity} onClick={() => send(null, 1)}>Araç çıktı</button>
          </div>
          <button type="button" className="mt-1 h-11 text-sm font-semibold underline" onClick={() => setEditing(true)}>Sayıyı baştan gir</button>
        </>
      )}
      <Note>{note}</Note>
    </li>
  );
}

function Rows({ title, empty, rows, now }: { title: string; empty: string; rows: Booking[]; now?: Date }) {
  return (
    <section className="mt-8">
      <h2 className={h2}>{title}</h2>
      {!rows.length ? <p className="mt-2 text-soluk">{empty}</p> : (
        <ul className="mt-2 divide-y divide-cizgi border-y border-cizgi">
          {rows.map((r) => (
            <li key={r.id} className="grid grid-cols-[1fr_auto] gap-x-4 py-3 sm:grid-cols-[9rem_1fr_auto]">
              <b className="text-lg">{r.plate}</b>
              <span className="order-last col-span-2 text-sm text-soluk sm:order-none sm:col-span-1 sm:self-center">{formatDay(r.from)} {formatClock(r.from)} – {formatClock(r.to)}, {VEHICLE_LABELS[r.type].toLocaleLowerCase("tr")}</span>
              {now && r.to < now ? <b className="self-center text-dolu">Süresi doldu</b> : <span className="self-center font-semibold">{formatKurus(r.price_kurus)}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Gate({ lot, onDone }: { lot: string; onDone: () => void }) {
  const [out, setOut] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ good: boolean; title: string; text: string } | null>(null);
  async function pass(by: { code: string } | { plate: string }) {
    setScanning(false);
    setBusy(true);
    setResult(null);
    try {
      const r = await gate(lot, out, by);
      const text = out ? `Alınacak ücret: ${formatKurus(r.fee_kurus ?? 0)}` : `${VEHICLE_LABELS[r.type as VehicleType]}, ${formatClock(r.ends_at)} saatine kadar`;
      setResult({ good: true, title: `${r.plate} ${out ? "çıktı" : "girdi"}`, text: r.counted ? `${text}. Boş yer sayısı güncellendi.` : text });
      onDone();
    } catch (e) {
      setResult({ good: false, title: out ? "Çıkış yapılamadı" : "Giriş yapılamadı", text: explain(e) });
    }
    setBusy(false);
  }
  return (
    <section className="bg-yuzey p-5 max-lg:order-first lg:sticky lg:top-5" aria-label="Kapı">
      <fieldset className="grid grid-cols-2" disabled={busy}>
        <legend className={`${h2} mb-3`}>Rezervasyonlu araç</legend>
        {[false, true].map((v) => (
          <label key={String(v)} className="relative grid h-12 cursor-pointer place-items-center border border-cizgi font-bold has-checked:border-epoksi has-checked:bg-epoksi has-checked:text-epoksi-ustu has-focus-visible:outline-3 has-focus-visible:outline-levha">
            <input type="radio" name="way" className="sr-only" checked={out === v} onChange={() => { setOut(v); setResult(null); }} />{v ? "Çıkış" : "Giriş"}
          </label>
        ))}
      </fieldset>
      <div className="mt-4">
        {scanning ? (
          <>
            <Scanner onCode={(code) => void pass({ code })} />
            <button type="button" className={`${quiet} mt-2 w-full`} onClick={() => setScanning(false)}>Kamerayı kapat</button>
          </>
        ) : <button type="button" className={`${primary} w-full`} disabled={busy} onClick={() => { setResult(null); setScanning(true); }}><ScanLine size={20} /> Kodu okut</button>}
      </div>
      <form className="mt-4 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget; void pass({ plate: String(new FormData(f).get("plate")) }).then(() => f.reset()); }}>
        <label className="min-w-0 flex-1 text-sm">ya da plakayı yaz<input className={`${field} uppercase`} name="plate" autoComplete="off" maxLength={12} required /></label>
        <button className={quiet} disabled={busy}>{out ? "Çıkış yap" : "Giriş yap"}</button>
      </form>
      <div role="status" aria-live="assertive">
        {result && <div className={`mt-4 border-l-8 py-1 pl-4 ${result.good ? "border-epoksi" : "border-dolu"}`}><b className="text-xl">{result.title}</b><p>{result.text}</p></div>}
      </div>
    </section>
  );
}
