/** İSPARK açık verisinde kaç kaydın ölçüm zamanı var ve ne kadar eski? npm run olc:ispark (yalnızca okur) */
import { writeFileSync } from "node:fs";
import { assess } from "../packages/core/src/confidence.ts";
import { isCarLot, parseIsparkDate } from "../packages/core/src/ispark.ts";

const API = "https://api.ibb.gov.tr/ispark";
const get = async (p: string) => (await fetch(`${API}/${p}`, { signal: AbortSignal.timeout(20_000) })).json();
type Park = { parkID: number; parkName: string; capacity: number; emptyCapacity: number; lat: string; lng: string };
const all = (await get("Park")) as Park[];
const queue = all.filter((p) => p.capacity > 0 && Number(p.lat) && Number(p.lng) && isCarLot(p.parkName));
const total = queue.length;
const rows: { id: number; capacity: number; empty: number; updated: string | null; age_min: number | null; level: string }[] = [];
await Promise.all(Array.from({ length: 5 }, async () => {
  for (let p = queue.shift(); p; p = queue.shift()) {
    const d = await get(`ParkDetay?id=${p.parkID}`).then((x) => x[0], () => null);
    const updated = parseIsparkDate(d?.updateDate), now = new Date();
    const a = assess({ capacity: p.capacity, free: p.emptyCapacity, source: "ispark", measuredAt: updated }, now);
    rows.push({ id: p.parkID, capacity: p.capacity, empty: p.emptyCapacity, updated, age_min: updated ? Math.round((now.getTime() - Date.parse(updated)) / 6000) / 10 : null, level: a.level });
  }
}));
const count = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).length;
const ages = rows.flatMap((r) => r.age_min ?? []).sort((a, b) => a - b);
const summary = {
  returned: all.length, used: total, with_time: count((r) => !!r.updated), without_time: count((r) => !r.updated),
  without_time_empty_is_1: count((r) => !r.updated && r.empty === 1), live: count((r) => r.level === "live"), aging: count((r) => r.level === "aging"), hidden: count((r) => r.level === "unknown"),
  median_age_min: ages[Math.floor(ages.length / 2)],
};
const at = new Date().toISOString(), file = `docs/olcum/ispark-${at.slice(0, 19).replaceAll(":", "")}.json`;
writeFileSync(file, JSON.stringify({ at, summary, rows }, null, 1));
console.log(summary, file);
