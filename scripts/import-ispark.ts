/** İSPARK otoparklarını ve boş yer sayılarını içe aktarır: npm run ispark  (-- --dene: veritabanına yazmaz) */
import { isCarLot, parseIsparkDate } from "../packages/core/src/ispark.ts";
import { closeDb, openDb } from "./db.ts";

type Park = { parkID: number; parkName: string; lat: string; lng: string; capacity: number; emptyCapacity: number; workHours: string; district: string };
type Detail = { updateDate: string | null; tariff: string | null; address: string | null };
const API = "https://api.ibb.gov.tr/ispark";
async function get<T>(path: string): Promise<T> {
  const r = await fetch(`${API}/${path}`, { signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`İSPARK ${path}: ${r.status}`);
  return r.json() as Promise<T>;
}

const all = await get<Park[]>("Park");
const parks = all.filter((p) => p.capacity > 0 && Number(p.lat) && Number(p.lng) && isCarLot(p.parkName));
const rows: { p: Park; d: Detail | null; at: string | null }[] = [];
const queue = [...parks];
await Promise.all(
  Array.from({ length: 5 }, async () => {
    for (let p = queue.shift(); p; p = queue.shift()) {
      const d = await get<Detail[]>(`ParkDetay?id=${p.parkID}`).then((x) => x[0] ?? null, () => null);
      rows.push({ p, d, at: parseIsparkDate(d?.updateDate) });
    }
  }),
);
console.log(`${all.length} otopark geldi, ${rows.length} uygun, ${rows.filter((r) => r.at).length} tanesinde ölçüm zamanı var, ${rows.filter((r) => !r.d).length} detay alınamadı.`);

if (!process.argv.includes("--dene")) {
  const data = JSON.stringify(rows.map(({ p, d, at }) => {
    const hours = /^(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})$/.exec(p.workHours.trim());
    const day = hours && hours[1] < hours[2] ? hours : null;
    const measured = at && p.emptyCapacity >= 0 && p.emptyCapacity <= p.capacity;
    return {
      ispark_id: p.parkID, name: p.parkName, address: d?.address || p.district, lat: Number(p.lat), lng: Number(p.lng),
      opens_at: day?.[1] ?? null, closes_at: day?.[2] ?? null, tariff: d?.tariff || null,
      capacity: p.capacity, free: measured ? p.emptyCapacity : null, measured_at: measured ? at : null,
    };
  }));
  const from = `jsonb_to_recordset($1::jsonb) as x(ispark_id int, name text, address text, lat float8, lng float8,
    opens_at time, closes_at time, tariff text, capacity int, free int, measured_at timestamptz)`;
  const db = await openDb();
  try {
    await db.query("begin");
    await db.query(
      `insert into public.lots (ispark_id, name, address, lat, lng, opens_at, closes_at, tariff, status)
       select ispark_id, name, address, lat, lng, opens_at, closes_at, tariff, 'approved' from ${from}
       on conflict (ispark_id) do update set name=excluded.name, address=excluded.address, lat=excluded.lat, lng=excluded.lng,
         opens_at=excluded.opens_at, closes_at=excluded.closes_at, tariff=coalesce(excluded.tariff, lots.tariff)`, [data]);
    await db.query(
      `insert into public.lot_capacities (lot_id, type, capacity) select l.id, 'car', x.capacity from ${from} join public.lots l using (ispark_id)
       on conflict (lot_id, type) do update set capacity=excluded.capacity`, [data]);
    await db.query(
      `select public.record_occupancy(l.id, 'car', 'ispark', x.free, null, x.measured_at, 'ispark:' || (x.measured_at at time zone 'UTC'))
       from ${from} join public.lots l using (ispark_id) where x.measured_at is not null`, [data]);
    await db.query("commit");
    console.log(`${new Date().toLocaleTimeString("tr-TR")} Veritabanına yazıldı.`);
  } finally {
    await closeDb(db); // commit edilmediyse kapanan bağlantı işlemi geri alır
  }
}
process.exit();
