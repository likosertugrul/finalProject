"use client";
import { Minus, Plus } from "lucide-react";
import { askForReminders } from "@/lib/notify";
import { isAndroid } from "@/lib/parked";
import { useEffect, useRef, useState } from "react";
import { formatKurus, priceKurus, VEHICLE_LABELS, type VehicleType } from "@parknet/core";
import { book, explain, formatClock, formatDay, fromLocalInput, loadVehicles, lotRules, toLocalInput, useSession, type Vehicle } from "@/lib/account";
import type { Lot } from "@/lib/lots";
import { AddVehicle, field, primary, SignIn } from "./account";

const QUARTER = 15 * 60_000;
const nextQuarter = () => new Date(Math.ceil(Date.now() / QUARTER) * QUARTER);

export function Booking({ lot, type, onBooked }: { lot: Lot; type: VehicleType; onBooked: () => void }) {
  const session = useSession();
  if (session === undefined) return null;
  if (!session) return <SignIn why="Yer ayırmak için giriş yap." />;
  return <Form key={session.user.id} lot={lot} type={type} onBooked={onBooked} />;
}

function Form({ lot, type, onBooked }: { lot: Lot; type: VehicleType; onBooked: () => void }) {
  const [cars, setCars] = useState<Vehicle[] | null>(null);
  const [car, setCar] = useState("");
  const [start, setStart] = useState(() => toLocalInput(nextQuarter()));
  const [hours, setHours] = useState(2);
  const [rules, setRules] = useState<{ grace_minutes: number; cancel_before_minutes: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  // Aynı seçim yeniden gönderilirse (kopan bağlantı) ikinci rezervasyon oluşmaz
  const attempt = useRef({ of: "", key: "" });

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    loadVehicles().then((all) => {
      const fit = all.filter((v) => v.type === type);
      setCars(fit);
      setCar(fit[0]?.id ?? "");
    }, (e) => setNote(explain(e)));
    lotRules(lot.id).then(setRules, () => {});
  }, [lot.id, type]);

  const from = start ? fromLocalInput(start) : null;
  const canCancel = !!from && !!rules && from.getTime() - rules.cancel_before_minutes * 60_000 > now;
  const to = from && new Date(from.getTime() + hours * 3_600_000);
  async function submit() {
    if (!from || !to || !car) return;
    const of = `${lot.id}|${car}|${start}|${hours}`;
    if (attempt.current.of !== of) attempt.current = { of, key: crypto.randomUUID() };
    setBusy(true);
    setNote("");
    try {
      await book(lot.id, car, from, to, attempt.current.key);
      await askForReminders().catch(() => {});
      onBooked();
    } catch (e) {
      setNote(explain(e));
      setBusy(false);
    }
  }

  const step = "grid size-12 place-items-center border border-cizgi bg-yuzey disabled:opacity-40";
  return (
    <div className="grid gap-5">
      {cars && !cars.length && (
        <div>
          <p className="mb-3 font-bold">{VEHICLE_LABELS[type]} ekle</p>
          <AddVehicle type={type} onAdded={(v) => { setCars([v]); setCar(v.id); }} />
        </div>
      )}
      {!!cars?.length && (
        <>
          <label className="text-sm">Araç
            <select className={field} value={car} onChange={(e) => setCar(e.target.value)}>{cars.map((v) => <option key={v.id} value={v.id}>{v.plate}</option>)}</select>
          </label>
          <label className="text-sm">Geliş<input className={field} type="datetime-local" step={900} value={start} onChange={(e) => setStart(e.target.value)} required /></label>
          <div className="flex items-center justify-between">
            <span className="text-sm">Süre</span>
            <span className="flex items-center gap-3">
              <button type="button" className={step} aria-label="Bir saat azalt" disabled={hours <= 1} onClick={() => setHours(hours - 1)}><Minus size={18} /></button>
              <output className="w-16 text-center text-lg font-extrabold">{hours} saat</output>
              <button type="button" className={step} aria-label="Bir saat artır" disabled={hours >= 24} onClick={() => setHours(hours + 1)}><Plus size={18} /></button>
            </span>
          </div>
          {from && to && (
            <div className="border-t border-cizgi pt-4">
              <p className="flex items-baseline justify-between gap-4"><span>{formatDay(from)}, {formatClock(from)} – {formatClock(to)}</span><b className="text-xl">{formatKurus(priceKurus(from, to, lot.hourlyKurus!))}</b></p>
              {rules && <p className="mt-2 text-sm text-soluk">Yerin saat {formatClock(new Date(from.getTime() + rules.grace_minutes * 60_000))} olana kadar tutulur. {canCancel ? `Gelişinden ${rules.cancel_before_minutes} dakika öncesine kadar iptal edebilirsin.` : "Gelişine az kaldığı için bu rezervasyon iptal edilemez."} Ücreti otoparkta ödersin.{isAndroid() && " Gelişinden 15 dakika önce ve park süren bitmeden 10 dakika önce telefonuna hatırlatma gelir."}</p>}
            </div>
          )}
          <button type="button" className={primary} disabled={busy || !from} onClick={submit}>{busy ? "Yer ayrılıyor…" : "Yer ayır"}</button>
        </>
      )}
      <p role="status" className="text-sm font-semibold text-dolu empty:hidden">{note}</p>
    </div>
  );
}
