"use client";
import { CarFront, Download, MapPin, Ticket, X } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { APK_URL, isAndroid } from "@/lib/parked";
import { Finder } from "./finder";
import { MyCar } from "./my-car";
import { Reservations } from "./reservations";

const TABS = [
  { id: "find", label: "Otopark bul", Icon: MapPin },
  { id: "tickets", label: "Rezervasyon", Icon: Ticket },
  { id: "car", label: "Arabam", Icon: CarFront },
] as const;

/** Sekmeler ayrı sayfa değil: harita sekme değişince yeniden yüklenmez. */
export function Shell() {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("find");
  return (
    <div className="grid h-dvh grid-rows-[minmax(0,1fr)_auto_auto]">
      <div className="relative min-h-0">
        <div className="absolute inset-0" inert={tab !== "find"}><Finder onBooked={() => setTab("tickets")} /></div>
        <div className={`absolute inset-0 z-10 bg-beton pt-[env(safe-area-inset-top)] ${tab === "tickets" ? "" : "hidden"}`}><Reservations active={tab === "tickets"} /></div>
        <div className={`absolute inset-0 z-10 bg-beton pt-[env(safe-area-inset-top)] ${tab === "car" ? "" : "hidden"}`}><MyCar active={tab === "car"} /></div>
      </div>
      <ApkStrip />
      <nav aria-label="Ana bölümler" className="z-20 grid grid-cols-3 border-t border-cizgi bg-yuzey pb-[env(safe-area-inset-bottom)]">
        {TABS.map(({ id, label, Icon }) => (
          <button key={id} type="button" aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)} className="flex h-15 flex-col items-center justify-center gap-0.5 text-sm font-semibold text-soluk focus-visible:-outline-offset-3 aria-[current=page]:text-epoksi">
            <Icon size={20} /> {label}
          </button>
        ))}
      </nav>
    </div>
  );
}

const noop = () => () => {};
const stored = () => {
  try {
    return localStorage.getItem("apk-strip");
  } catch {
    return null; // depolama kapalıysa şerit yine görünür
  }
};

/** Yalnızca web sürümünde: Android uygulamasına geçiş. Kapatılınca bu tarayıcıda bir daha görünmez. */
function ApkStrip() {
  const [closed, setClosed] = useState(false);
  // Statik derlemede sunucu görüntüsü şeritsizdir; tarayıcıda ilk çizimden sonra karar verilir
  const show = useSyncExternalStore(noop, () => !isAndroid() && stored() !== "closed", () => false);
  if (!show || closed) return null;
  return (
    <div className="z-20 flex items-center border-t border-cizgi bg-yuzey text-sm">
      <a href={APK_URL} download className="flex min-h-12 flex-1 items-center gap-2 px-4 font-semibold">
        <Download size={18} className="text-epoksi" aria-hidden />
        Android uygulamasını indir <span className="font-normal text-soluk max-sm:hidden">· park yerini kendiliğinden kaydeder</span>
      </a>
      <button type="button" aria-label="Kapat" className="grid size-12 place-items-center text-soluk" onClick={() => { setClosed(true); try { localStorage.setItem("apk-strip", "closed"); } catch {} }}>
        <X size={18} />
      </button>
    </div>
  );
}
