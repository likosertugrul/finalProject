"use client";
import type { Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useState } from "react";
import { db, explain, isAdmin, myLots, type Lot } from "@/lib/db";
import { LotForm } from "./lot-form";
import { Review } from "./review";
import { Today } from "./today";
import { field, Note, primary } from "./ui";

export function Panel() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    const { data } = db.auth.onAuthStateChange((_, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  if (session === undefined) return null;
  return session ? <Home key={session.user.id} user={session.user.id} /> : <SignIn />;
}

function SignIn() {
  const [isNew, setNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [sent, setSent] = useState(false);
  async function submit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setSent(false);
    const who = { email: String(f.get("email")).trim(), password: String(f.get("password")) };
    setBusy(true);
    setNote("");
    if (isNew) {
      const { data, error } = await db.auth.signUp({ ...who, options: { emailRedirectTo: `${location.origin}/panel` } });
      if (error) setNote(explain(error));
      else if (!data.session) {
        setNew(false);
        setSent(true);
        setNote("Hesabını onaylaman için e-posta gönderdik. Bağlantıya tıkladıktan sonra buradan giriş yap.");
      }
    } else {
      const { error } = await db.auth.signInWithPassword(who);
      if (error) setNote(explain(error));
    }
    setBusy(false);
  }
  return (
    <main className="mx-auto grid min-h-dvh max-w-sm content-center p-5">
      <h1 className="border-8 border-b-0 border-epoksi px-5 pt-6 pb-2 font-stencil text-4xl text-epoksi">ParkNet</h1>
      <form onSubmit={submit} className="mt-6 grid gap-4 text-sm">
        <p className="text-base">
          {isNew
            ? "Hesap aç, otoparkını ekle. Yönetici onayladıktan sonra otoparkın sürücülere görünür."
            : "Otoparkını yönetmek için giriş yap. Sürücü uygulamasındaki hesabın burada da geçerli."}
        </p>
        <label>E-posta<input className={field} name="email" type="email" autoComplete="email" required /></label>
        <label>Şifre<input className={field} name="password" type="password" minLength={6} autoComplete={isNew ? "new-password" : "current-password"} required /></label>
        <Note good={sent}>{note}</Note>
        <button className={primary} disabled={busy}>{isNew ? "Hesap aç" : "Giriş yap"}</button>
        <button type="button" className="h-12 font-semibold underline" onClick={() => { setNew(!isNew); setNote(""); setSent(false); }}>
          {isNew ? "Hesabım var, giriş yap" : "Hesabım yok, hesap aç"}
        </button>
      </form>
    </main>
  );
}

type View = "today" | "settings" | "new" | "review";
function Home({ user }: { user: string }) {
  const [lots, setLots] = useState<Lot[] | null>(null);
  const [admin, setAdmin] = useState(false);
  const [current, setCurrent] = useState("");
  const [view, setView] = useState<View>("today");
  const [note, setNote] = useState("");
  const load = useCallback(() => myLots(user).then((l) => { setLots(l); setNote(""); }, (e) => setNote(explain(e))), [user]);
  useEffect(() => {
    void load();
    isAdmin().then(setAdmin, () => {});
  }, [load]);
  if (!lots) return <main className="p-5"><Note>{note}</Note></main>;

  const lot = lots.find((l) => l.id === current) ?? lots[0];
  const shown: View = !lot && view !== "review" ? "new" : view;
  const tabs: [View, string][] = [...(lot ? ([["today", "Bugün"], ["settings", "Ayarlar"]] as [View, string][]) : []), ["new", "Otopark ekle"], ...(admin ? ([["review", "Onaylar"]] as [View, string][]) : [])];
  return (
    <>
      <header className="border-b border-cizgi bg-yuzey">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 px-5">
          <span className="py-3 font-stencil text-2xl text-epoksi">ParkNet</span>
          <nav aria-label="Panel" className="order-last -mx-5 flex w-[calc(100%+2.5rem)] overflow-x-auto px-2 md:order-none md:mx-0 md:w-auto md:px-0">
            {tabs.map(([id, label]) => <button key={id} type="button" aria-current={shown === id ? "page" : undefined} onClick={() => setView(id)} className="h-14 shrink-0 border-b-4 border-transparent px-3 font-semibold text-soluk focus-visible:-outline-offset-3 aria-[current=page]:border-epoksi aria-[current=page]:text-murekkep">{label}</button>)}
          </nav>
          <button type="button" className="ml-auto h-12 text-sm font-semibold underline" onClick={() => db.auth.signOut({ scope: "local" })}>Çıkış yap</button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-5 pb-16">
        <Note>{note}</Note>
        {lot && (shown === "today" || shown === "settings") && (
          <div className="mb-6">
            {lots.length > 1 ? (
              <select aria-label="Otopark" className="-ml-1 h-12 max-w-full bg-transparent text-2xl font-extrabold" value={lot.id} onChange={(e) => setCurrent(e.target.value)}>
                {lots.map((l) => <option key={l.id} value={l.id} className="bg-yuzey text-base">{l.name}</option>)}
              </select>
            ) : <h1 className="text-2xl font-extrabold">{lot.name}</h1>}
            <p className="text-sm text-soluk">{lot.address}{lot.is_simulated && ". Simülasyon otoparkı: gerçek bir yer değildir."}</p>
          </div>
        )}
        {shown === "new" && <h1 className="mb-6 text-2xl font-extrabold">Otopark ekle</h1>}
        {shown === "review" && <h1 className="mb-6 text-2xl font-extrabold">Otopark onayları</h1>}
        {shown === "today" && lot && <Today key={lot.id} lot={lot} />}
        {shown === "settings" && lot && <LotForm key={lot.id} lot={lot} user={user} onSaved={load} />}
        {shown === "new" && <LotForm key="new" user={user} onSaved={async (id) => { await load(); setCurrent(id); setView("today"); }} />}
        {shown === "review" && <Review onChange={load} />}
      </main>
    </>
  );
}
