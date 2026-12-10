"use client";

import { useEffect, useState } from "react";
import { assess, confidenceLabel } from "@parknet/core";
import { loadFloor, pick, reading, type FloorLot } from "@/lib/showcase";

/** Sayılar sunucuda çizilir; ekran açıkken yaşları ilerler ve dakikada bir yenilenir. */
export function LiveFloor({ initial, at }: { initial: FloorLot[]; at: string }) {
  const [all, setAll] = useState(initial);
  const [now, setNow] = useState(() => new Date(at));
  useEffect(() => {
    const first = setTimeout(() => setNow(new Date()), 0);
    const tick = setInterval(() => setNow(new Date()), 15_000);
    const load = setInterval(() => loadFloor().then(setAll, () => {}), 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(tick);
      clearInterval(load);
    };
  }, []);

  const shown = pick(all, now);
  const levels = all.map((l) => assess(reading(l), now).level);
  const count = (lv: string) => levels.filter((x) => x === lv).length;

  return (
    <div>
      <ul className="-mx-5 flex snap-x gap-x-8 overflow-x-auto px-5 pb-2 sm:mx-0 sm:px-0 lg:justify-between" aria-label="Şişli çevresindeki otoparklar, otomobil için">
        {shown.map((l) => {
          const c = assess(reading(l), now);
          return (
            <li key={l.id} className="w-36 shrink-0 snap-start sm:w-40">
              <span className="bay text-[64px] sm:text-[80px]" data-level={c.level} data-full={c.free === 0}>
                <span className="paint" aria-hidden>{c.free ?? ""}</span>
              </span>
              <p className="mt-3 line-clamp-2 text-sm leading-snug font-bold">{l.name}</p>
              <p className="mt-1 text-sm text-soluk">
                {c.free === null ? "Güncel veri yok" : <>{c.free} boş<span className="mx-1.5" aria-hidden>·</span>{confidenceLabel(c)}</>}
              </p>
              <p className="mt-0.5 text-xs tracking-wide text-soluk uppercase">{l.is_simulated ? "Simülasyon" : l.is_ispark ? "İSPARK" : "Ortak otopark"}</p>
            </li>
          );
        })}
      </ul>
      <p className="mt-6 border-t border-dashed border-cizgi pt-4 text-sm text-soluk">
        5 km içinde {all.length} otopark: {count("live")} canlı, {count("aging")} eskiyor, {count("unknown")} için güncel veri yok.
      </p>
    </div>
  );
}
