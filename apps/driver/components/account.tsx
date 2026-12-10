"use client";
import { useState } from "react";
import { BODIES, bodiesOf, needsHeight, type Body, type VehicleType } from "@parknet/core";
import { addVehicle, explain, type Vehicle } from "@/lib/account";
import { supabase } from "@/lib/lots";

export const primary = "flex h-14 w-full items-center justify-center gap-2 bg-epoksi font-bold text-epoksi-ustu disabled:opacity-60";
export const field = "mt-1 h-12 w-full border border-cizgi bg-yuzey px-3 text-base font-semibold";

export function SignIn({ why }: { why: string }) {
  const [isNew, setNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  async function submit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const who = { email: String(f.get("email")).trim(), password: String(f.get("password")) };
    setBusy(true);
    setNote("");
    try {
      const { data, error } = isNew ? await supabase!.auth.signUp(who) : await supabase!.auth.signInWithPassword(who);
      if (error) throw error;
      if (!data.session) {
        setNew(false);
        setNote("Hesabını onaylaman için e-posta gönderdik. Onayladıktan sonra giriş yap.");
      }
    } catch (err) {
      setNote(explain(err));
    }
    setBusy(false);
  }
  return (
    <form onSubmit={submit} className="grid gap-4">
      <p>{why}</p>
      <label className="text-sm">E-posta<input className={field} name="email" type="email" autoComplete="email" required /></label>
      <label className="text-sm">Şifre<input className={field} name="password" type="password" minLength={6} autoComplete={isNew ? "new-password" : "current-password"} required /></label>
      <p role="status" className="text-sm font-semibold text-dolu empty:hidden">{note}</p>
      <button className={primary} disabled={busy}>{isNew ? "Hesap aç" : "Giriş yap"}</button>
      <button type="button" className="h-12 font-semibold underline" onClick={() => { setNew(!isNew); setNote(""); }}>{isNew ? "Hesabım var, giriş yap" : "Hesabım yok, hesap aç"}</button>
    </form>
  );
}

/** type verilirse yalnızca o tipe uyan gövdeler sorulur (rezervasyon sırasında) */
export function AddVehicle({ type, onAdded }: { type?: VehicleType; onAdded: (v: Vehicle) => void }) {
  const bodies = bodiesOf(type);
  const [body, setBody] = useState<Body | null>(bodies.length === 1 ? bodies[0] : null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const tall = !!body && needsHeight(BODIES[body].type);
  async function submit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!body) return setNote("Aracının tipini seç.");
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setNote("");
    try {
      onAdded(await addVehicle(body, String(f.get("plate")), tall ? Number(f.get("height")) : null));
    } catch (err) {
      setNote(explain(err));
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="grid gap-4 text-sm">
      {bodies.length > 1 && (
        <fieldset>
          <legend className="mb-1">Aracının tipi</legend>
          <div className="grid grid-cols-2 gap-2">
            {bodies.map((b) => (
              <label key={b} className="relative grid h-12 cursor-pointer place-items-center border border-cizgi bg-yuzey text-base font-semibold has-checked:border-epoksi has-checked:bg-epoksi has-checked:text-epoksi-ustu has-focus-visible:outline-3 has-focus-visible:outline-levha">
                <input type="radio" name="body" className="sr-only" checked={body === b} onChange={() => { setBody(b); setNote(""); }} />
                {BODIES[b].label}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <label>Plaka<input name="plate" className={`${field} uppercase placeholder:normal-case`} placeholder="34 ABC 123" autoCapitalize="characters" autoComplete="off" maxLength={12} required /></label>
      {tall && (
        <label>Yükseklik (cm)<input name="height" className={field} type="number" inputMode="numeric" min={100} max={500} required />
          <span className="mt-1 block text-soluk">Aracın en yüksek noktası. Sığmayacağın otoparkta yer ayırmanı önler.</span>
        </label>
      )}
      <p role="status" className="font-semibold text-dolu empty:hidden">{note}</p>
      <button className="h-12 border-2 border-epoksi text-base font-bold text-epoksi disabled:opacity-60" disabled={busy}>Aracı ekle</button>
    </form>
  );
}
