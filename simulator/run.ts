/**
 * Simülasyon otoparkları: npm run sim  (-- --kur: yalnızca otoparkları oluşturur)
 * Hepsi is_simulated işaretlidir ve uygulamada simülasyon diye görünür; gerçek yer değildirler.
 * Doluluk, gerçek kaynaklarla aynı yoldan (record_occupancy) girer. Durdurulunca veri eskir, sayılar gizlenir.
 */
import type pg from "pg";
import { closeDb, openDb } from "../scripts/db.ts";

type T = "motorcycle" | "car" | "van" | "truck";
type S = "automatic" | "camera" | "manual";
// [kapasite, rezervasyonsuz gelenlere ayrılan, saatlik kuruş]
type Lot = { n: number; name: string; address: string; lat: number; lng: number; h: number | null; source: S; types: Partial<Record<T, [number, number, number]>> };
const LOTS: Lot[] = [
  { n: 1, name: "Simülasyon Şişli Katlı", address: "Şişli", lat: 41.0622, lng: 28.9905, h: 210, source: "automatic", types: { car: [120, 20, 9000], motorcycle: [20, 4, 4000] } },
  { n: 2, name: "Simülasyon Mecidiyeköy Açık", address: "Mecidiyeköy, Şişli", lat: 41.0668, lng: 28.9948, h: null, source: "camera", types: { car: [45, 10, 8000], van: [12, 2, 12000], truck: [4, 1, 20000] } },
  { n: 3, name: "Simülasyon Nişantaşı Küçük", address: "Nişantaşı, Şişli", lat: 41.0521, lng: 28.9918, h: 190, source: "manual", types: { car: [14, 3, 11000], motorcycle: [6, 1, 5000] } },
  { n: 4, name: "Simülasyon Beşiktaş", address: "Beşiktaş", lat: 41.0438, lng: 29.0046, h: 220, source: "automatic", types: { car: [80, 15, 10000], van: [8, 1, 14000], motorcycle: [15, 3, 4500] } },
  { n: 5, name: "Simülasyon Kadıköy", address: "Kadıköy", lat: 40.9912, lng: 29.0276, h: 200, source: "automatic", types: { car: [95, 15, 8500], motorcycle: [25, 5, 4000] } },
  { n: 6, name: "Simülasyon Kadıköy Yük", address: "Hasanpaşa, Kadıköy", lat: 40.9958, lng: 29.0421, h: null, source: "camera", types: { van: [18, 3, 11000], truck: [10, 2, 18000] } },
];
const id = (n: number) => `51300000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const once = process.argv.includes("--kur");

async function run(db: pg.Client) {
  const record = (l: Lot, type: T, free: number | null, delta: number | null) =>
    db.query("select public.record_occupancy($1,$2,$3,$4,$5,now())", [id(l.n), type, l.source, free, delta]);
  const free = new Map<string, number>();
  for (const l of LOTS) {
    // Var olan otoparkın sahibi ve sahibin değiştirdiği ayarlar korunur
    await db.query(
      `insert into public.lots (id,name,address,lat,lng,max_height_cm,status,is_simulated) values ($1,$2,$3,$4,$5,$6,'approved',true) on conflict (id) do nothing`,
      [id(l.n), l.name, l.address, l.lat, l.lng, l.h]);
    for (const [type, [cap, walk, rate]] of Object.entries(l.types) as [T, [number, number, number]][]) {
      await db.query("insert into public.lot_capacities values ($1,$2,$3,$4,$5) on conflict do nothing", [id(l.n), type, cap, walk, rate]);
      const { capacity, fresh } = (await db.query(
        `select c.capacity, coalesce(o.measured_at > now() - interval '1 hour', false) fresh from public.lot_capacities c
         left join public.lot_occupancy o using (lot_id, type) where c.lot_id=$1 and c.type=$2`, [id(l.n), type])).rows[0];
      if (l.source === "manual" && fresh) continue; // panelden girilen sayının üzerine yazma
      const start = Math.round(capacity * (0.1 + Math.random() * 0.5));
      await record(l, type, start, null);
      free.set(`${l.n}:${type}`, start);
    }
  }
  console.log(`${LOTS.length} simülasyon otoparkı hazır.`);
  if (once) return;
  console.log("Araçlar girip çıkıyor. Durdurmak için Ctrl+C.");
  for (;;) {
    const caps = (await db.query("select lot_id, type, capacity from public.lot_capacities where lot_id = any($1)", [LOTS.map((l) => id(l.n))])).rows;
    for (const l of LOTS) {
      if (l.source === "manual") continue; // elle güncellenen otopark bilerek eskir
      if (l.source === "automatic") await db.query("select public.record_heartbeat($1,'automatic')", [id(l.n)]);
      for (const type of Object.keys(l.types) as T[]) {
        const key = `${l.n}:${type}`, cap: number = caps.find((c) => c.lot_id === id(l.n) && c.type === type).capacity;
        if (!cap) continue;
        const now = Math.min(cap, free.get(key)!);
        const step = Math.random() < 0.6 ? 0 : Math.random() < now / cap + 0.2 ? -1 : 1; // boşken dolar, doluyken boşalır
        const next = Math.min(cap, Math.max(0, now + step));
        // Bariyer fark, kamera toplam sayı bildirir
        if (l.source === "camera") await record(l, type, next, null);
        else if (next !== now) await record(l, type, null, next - now);
        free.set(key, next);
      }
    }
    await sleep(10_000);
  }
}

process.on("SIGINT", () => process.exit());
for (;;) {
  let db: pg.Client | undefined;
  try {
    db = await openDb();
    await run(db);
    await closeDb(db);
    break;
  } catch (e) {
    if (db) await closeDb(db);
    if (once) throw e;
    console.log(`${new Date().toLocaleTimeString("tr-TR")} Bağlantı koptu (${(e as Error).message}). 5 saniye sonra yeniden denenecek.`);
    await sleep(5_000);
  }
}
process.exit();
