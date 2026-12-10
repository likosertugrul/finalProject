/**
 * Boş yer sayısı ne kadar doğru? npm run olc:doluluk
 * Sanal bir otoparkın gerçek doluluğu ile uygulamanın göstereceği sayı (packages/core assess) dakikada bir karşılaştırılır.
 * SİMÜLASYONDUR: hata oranları aşağıdaki varsayımlardır, ölçülmemiştir. Aynı tohum aynı sonucu verir. Eşikler bu veriye göre ayarlanmadı.
 */
import { writeFileSync } from "node:fs";
import { assess, THRESHOLDS } from "../packages/core/src/confidence.ts";
import type { OccupancySource } from "../packages/core/src/types.ts";

const CAP = 80, DAYS = 50, STAY_MIN = 120, TICK_S = 10;
const MISS = 0.01; // bariyerin kaçırdığı giriş-çıkış oranı (varsayım)
const MISREAD = 0.02; // kameranın yanlış sınıfladığı yer oranı (varsayım)
const OUTAGE = [10 * 60, 13 * 60]; // bağlantı kesintisi: 10:00–13:00
type Config = { name: string; source: OccupancySource; every?: number; outage?: boolean; rule?: boolean };
const CONFIGS: Config[] = [
  { name: "automatic", source: "automatic" },
  { name: "automatic, 3 h outage, first version", source: "automatic", outage: true },
  // 0006_outage.sql: kesinti 15 dakikayı aşınca tam sayım gelene kadar (burada gün sonuna kadar gelmiyor) sayı yenilenmez
  { name: "automatic, 3 h outage, recount required", source: "automatic", outage: true, rule: true },
  ...[1, 5, 10].map((every) => ({ name: `camera, every ${every} min`, source: "camera" as const, every })),
  ...[15, 30, 60, 120].map((every) => ({ name: `manual, every ${every} min`, source: "manual" as const, every })),
];
function rng(seed: number) { // mulberry32
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Talep / kapasite: gece az, öğleden sonra kapasitenin üstünde */
const demand = (min: number) => 0.2 + 0.95 * Math.max(0, Math.sin(((min / 60 - 6) / 16) * Math.PI)) ** 1.5;

const mean = (a: number[]) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 100) / 100 : null);
const pct = (n: number, of: number) => (of ? Math.round((n / of) * 1000) / 10 : null);

const results = CONFIGS.map((c) => {
  const err = { live: [] as number[], aging: [] as number[], unknown: [] as number[] };
  const afterOutage: number[] = []; // yalnızca gösterilen sayılar
  let full = 0, shownFreeWhenFull = 0, baseFreeWhenFull = 0;
  for (let day = 0; day < DAYS; day++) {
    const world = rng(1000 + day), sensor = rng(9000 + day); // dünya her kaynak için aynı
    let cars = Math.round(CAP * 0.2), free = CAP - cars, measured = 0, beat = 0;
    for (let s = 0; s < 86_400; s += TICK_S) {
      const min = s / 60;
      const down = !!c.outage && min >= OUTAGE[0] && min < OUTAGE[1];
      const blocked = down || (!!c.rule && s - Math.max(beat, measured) > THRESHOLDS.automatic.stale * 60);
      const leave = Array.from({ length: cars }, world).filter((r) => r < TICK_S / 60 / STAY_MIN).length;
      const arrive = world() < (demand(min) * CAP * TICK_S) / 60 / STAY_MIN ? 1 : 0;
      const moves = [...Array<number>(leave).fill(1), ...(arrive && cars - leave < CAP ? [-1] : [])];
      cars -= moves.reduce((a, b) => a + b, 0);
      if (c.source === "automatic") {
        for (const m of moves) if (sensor() >= MISS && !blocked) { free = Math.min(CAP, Math.max(0, free + m)); measured = s; } // record_occupancy ile aynı sınırlar
        if (s % 60 === 0 && !blocked) beat = s;
      } else if (s % (c.every! * 60) === 0) {
        free = CAP - cars;
        if (c.source === "camera") {
          const occupied = Array.from({ length: CAP }, (_, i) => (i < cars) !== sensor() < MISREAD).filter(Boolean).length;
          free = CAP - occupied;
        }
        measured = s;
      }
      if (s % 60 !== 30) continue;
      const truth = CAP - cars;
      const a = assess({ capacity: CAP, free, source: c.source, measuredAt: new Date(measured * 1000).toISOString(), heartbeatAt: c.source === "automatic" ? new Date(beat * 1000).toISOString() : null }, new Date(s * 1000));
      err[a.level].push(Math.abs(free - truth));
      if (c.outage && min >= OUTAGE[1] && a.level !== "unknown") afterOutage.push(Math.abs(free - truth));
      if (truth === 0) {
        full++;
        if (free > 0) baseFreeWhenFull++;
        if (a.free) shownFreeWhenFull++;
      }
    }
  }
  const total = DAYS * 1440, shown = [...err.live, ...err.aging];
  return {
    name: c.name, shown_pct: pct(shown.length, total), live_pct: pct(err.live.length, total),
    mae_shown: mean(shown), mae_live: mean(err.live), mae_aging: mean(err.aging), mae_hidden: mean(err.unknown),
    mae_always_show: mean([...shown, ...err.unknown]),
    full_minutes: full, shown_free_when_full_pct: pct(shownFreeWhenFull, full), always_show_free_when_full_pct: pct(baseFreeWhenFull, full),
    ...(c.outage ? { mae_after_outage: mean(afterOutage) } : {}),
  };
});
const at = new Date().toISOString();
const file = `docs/olcum/doluluk-${at.slice(0, 19).replaceAll(":", "")}.json`;
writeFileSync(file, JSON.stringify({ at, simulation: true, capacity: CAP, days: DAYS, stay_minutes: STAY_MIN, assumed: { barrier_miss: MISS, camera_misread_per_space: MISREAD, outage_minutes: OUTAGE }, thresholds: THRESHOLDS, results }, null, 1));
console.table(results);
console.log(file);
