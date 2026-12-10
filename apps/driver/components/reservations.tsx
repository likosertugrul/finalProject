"use client";
import { Navigation } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { encode } from "uqr";
import { BODIES, formatKurus, VEHICLE_LABELS } from "@parknet/core";
import { cancelReservation, explain, formatClock, formatDay, loadReservations, loadVehicles, useSession, type Reservation, type Vehicle } from "@/lib/account";
import { supabase } from "@/lib/lots";
import { AddVehicle, primary, SignIn } from "./account";

const STATUS = { booked: "Ayrıldı", checked_in: "İçeride", completed: "Tamamlandı", cancelled: "İptal edildi", no_show: "Gelinmedi" };

export function Reservations({ active }: { active: boolean }) {
  const session = useSession();
  return (
    <main className="h-full overflow-y-auto">
      <div className="mx-auto max-w-lg p-5">
        <h1 className="mb-5 text-2xl font-extrabold">Rezervasyonlarım</h1>
        {!supabase ? <p>Rezervasyon bu kurulumda kapalı.</p>
          : session === undefined ? null
          : session ? <List key={session.user.id} active={active} email={session.user.email ?? ""} />
          : <SignIn why="Ayırdığın yerleri ve giriş kodunu görmek için giriş yap." />}
      </div>
    </main>
  );
}

function List({ active, email }: { active: boolean; email: string }) {
  const [items, setItems] = useState<Reservation[] | null>(null);
  const [cars, setCars] = useState<Vehicle[]>([]);
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState("");
  const load = useCallback(() => loadReservations().then((r) => { setItems(r); setNote(""); }, (e) => setNote(explain(e))), []);

  useEffect(() => {
    if (!active) return;
    void load();
    loadVehicles().then(setCars, () => {});
    const t = setInterval(load, 30_000);
    const client = supabase!;
    // Görevli kodu okutunca fiş kendiliğinden "İçeride" olur
    const ch = client.channel("my-reservations").on("postgres_changes", { event: "*", schema: "public", table: "reservations" }, load).subscribe();
    return () => {
      clearInterval(t);
      void client.removeChannel(ch);
    };
  }, [active, load]);

  const live = (items ?? []).filter((r) => r.entry_code).reverse();
  const past = (items ?? []).filter((r) => !r.entry_code);
  return (
    <>
      <p role="status" className="mb-4 text-sm font-semibold text-dolu empty:hidden">{note}</p>
      {items && !live.length && <p>Bekleyen rezervasyonun yok. Haritadan bir otopark seçip yer ayırabilirsin.</p>}
      <div className="grid gap-6">{live.map((r) => <Ticket key={r.id} r={r} onChange={load} />)}</div>

      {!!past.length && (
        <section className="mt-8">
          <h2 className="text-lg font-extrabold">Geçmiş</h2>
          <ul className="divide-y divide-cizgi">
            {past.map((r) => (
              <li key={r.id} className="flex justify-between gap-4 py-3 text-sm">
                <span className="min-w-0"><b className="block truncate">{r.lot_name}</b><span className="text-soluk">{formatDay(r.starts_at)}</span></span>
                <span className="shrink-0 text-right">{STATUS[r.status]}{r.fee_kurus !== null && <b className="block">{formatKurus(r.fee_kurus)}</b>}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8 border-t border-cizgi pt-5">
        <h2 className="text-lg font-extrabold">Araçlarım</h2>
        <ul className="mb-3 divide-y divide-cizgi">
          {cars.map((v) => <li key={v.id} className="flex justify-between py-3"><b>{v.plate}</b><span className="text-soluk">{v.body ? BODIES[v.body].label : VEHICLE_LABELS[v.type]}</span></li>)}
        </ul>
        {adding ? <AddVehicle onAdded={(v) => { setCars([...cars, v]); setAdding(false); }} />
          : <button type="button" className="h-12 font-semibold underline" onClick={() => setAdding(true)}>Araç ekle</button>}
      </section>
      <p className="mt-6 flex items-center justify-between gap-4 border-t border-cizgi pt-3 text-sm">
        <span className="min-w-0 truncate text-soluk">{email}</span>
        <button type="button" className="h-12 shrink-0 font-semibold underline" onClick={() => supabase!.auth.signOut({ scope: "local" })}>Çıkış yap</button>
      </p>
    </>
  );
}

function Ticket({ r, onChange }: { r: Reservation; onChange: () => void }) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);
  const inside = r.status === "checked_in";
  const left = Math.round((Date.parse(r.ends_at) - now) / 60_000);
  const span = (m: number) => `${m >= 60 ? `${Math.floor(m / 60)} sa ` : ""}${m % 60} dk`;
  return (
    <article className="bg-yuzey">
      <header className="flex items-center justify-between gap-3 bg-epoksi px-5 py-3 text-epoksi-ustu">
        <b>{STATUS[r.status]}</b>
        <span className="text-sm font-semibold">{inside ? (left >= 0 ? `${span(left)} kaldı` : `${span(-left)} aşıldı`) : `Son giriş ${formatClock(r.arrive_by)}`}</span>
      </header>
      <div className="px-5 pt-5">
        <h2 className="text-xl leading-tight font-extrabold text-balance">{r.lot_name}</h2>
        <p className="mt-1 text-sm text-soluk">{r.address}</p>
        {r.is_simulated && <p className="mt-1 text-sm font-semibold">Simülasyon otoparkı: gerçek bir yer değildir.</p>}
        <p className="mt-4 font-stencil text-4xl leading-none text-epoksi">{formatClock(r.starts_at)}–{formatClock(r.ends_at)}</p>
        <p className="mt-2 flex justify-between gap-4 text-sm"><span>{formatDay(r.starts_at)}</span><b>{r.plate}</b><b>{formatKurus(r.price_kurus)}</b></p>
      </div>
      {/* Fişin yırtma çizgisi: altı görevliye gösterilen kısım */}
      <div className="mt-5 border-t-2 border-dashed border-cizgi p-5 text-center">
        <Qr text={r.entry_code!} />
        <p className="mt-3 text-sm">{inside ? "Çıkışta" : "Girişte"} bu kodu görevliye göster.</p>
      </div>
      <div className="px-5 pb-5">
        {!inside && <a className={primary} target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${r.lat},${r.lng}`}><Navigation size={18} /> Yol tarifi al</a>}
        {!inside && (now > Date.parse(r.cancel_until) ? <p className="mt-3 text-center text-sm text-soluk">İptal süresi geçti.</p>
          : asking ? (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" className="h-12 border border-cizgi font-semibold" onClick={() => setAsking(false)}>Vazgeç</button>
              <button type="button" className="h-12 border border-cizgi font-semibold text-dolu" onClick={() => cancelReservation(r.id).then(onChange, (e) => setNote(explain(e)))}>İptal et</button>
            </div>
          ) : <button type="button" className="mt-2 h-12 w-full font-semibold underline" onClick={() => setAsking(true)}>Rezervasyonu iptal et</button>)}
        <p role="status" className="mt-2 text-sm font-semibold text-dolu empty:hidden">{note}</p>
      </div>
    </article>
  );
}

/** Koyu temada da beyaz zeminde siyah: okuyucular ters renkli kodu okuyamayabilir */
function Qr({ text }: { text: string }) {
  const { data, size } = encode(text, { border: 2 });
  const d = data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ""))).join("");
  return <svg role="img" aria-label="Giriş kodu" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" className="mx-auto w-52 bg-white"><path d={d} fill="#000" /></svg>;
}
