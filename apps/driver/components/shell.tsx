"use client";
import { CarFront, MapPin, Ticket } from "lucide-react";
import { useState } from "react";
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
    <div className="grid h-dvh grid-rows-[minmax(0,1fr)_auto]">
      <div className="relative min-h-0">
        <div className="absolute inset-0" inert={tab !== "find"}><Finder onBooked={() => setTab("tickets")} /></div>
        <div className={`absolute inset-0 z-10 bg-beton pt-[env(safe-area-inset-top)] ${tab === "tickets" ? "" : "hidden"}`}><Reservations active={tab === "tickets"} /></div>
        <div className={`absolute inset-0 z-10 bg-beton pt-[env(safe-area-inset-top)] ${tab === "car" ? "" : "hidden"}`}><MyCar active={tab === "car"} /></div>
      </div>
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
