/**
 * Eşzamanlı rezervasyon denemesi, gerçek Supabase veritabanında: npm run olc:rezervasyon
 * Her turda BAĞLANTI kadar farklı sürücü, kapasitesi KAPASİTE olan otoparkın aynı saatini aynı anda ister.
 * Geçici kullanıcı ve otopark oluşturur, sonunda siler. Ham sonuç: docs/olcum/
 */
import { writeFileSync } from "node:fs";
import pg from "pg";

const CLIENTS = 10, ROUNDS = 20, CAPACITY = 3;
process.loadEnvFile(".env.local");
const open = async () => {
  const c = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  return c;
};
const clients: pg.Client[] = [];
const users = Array.from({ length: CLIENTS }, () => crypto.randomUUID());
const lot = crypto.randomUUID();
const rounds: { round: number; accepted: number; full: number; other: string[]; stored: number; ms: number[] }[] = [];
try {
  for (let i = 0; i < CLIENTS; i++) clients.push(await open());
  const db = clients[0];
  const cars: string[] = [];
  for (const [i, u] of users.entries()) {
    await db.query("insert into auth.users (id) values ($1)", [u]);
    cars.push((await db.query("insert into public.vehicles (user_id,type,plate) values ($1,'car',$2) returning id", [u, `34TST${100 + i}`])).rows[0].id);
  }
  // 0,0 noktasında: uygulamadaki aramalarda görünmez
  await db.query("insert into public.lots (id,name,lat,lng,status,is_simulated) values ($1,'Eşzamanlılık denemesi',0,0,'approved',true)", [lot]);
  await db.query("insert into public.lot_capacities values ($1,'car',$2,0,5000)", [lot, CAPACITY]);
  const base = Date.now() + 24 * 3_600_000;
  for (let round = 0; round < ROUNDS; round++) {
    const from = new Date(base + round * 3_600_000), to = new Date(from.getTime() + 3_600_000);
    const out = await Promise.all(clients.map(async (c, i) => {
      const t = performance.now();
      const error = await c.query("select public.create_reservation($1,$2,$3,$4,$5,gen_random_uuid())", [users[i], lot, cars[i], from, to]).then(() => null, (e: Error) => e.message);
      return { error, ms: Math.round(performance.now() - t) };
    }));
    const stored = (await db.query("select count(*)::int n from public.reservations where lot_id=$1 and lower(during)=$2", [lot, from])).rows[0].n;
    rounds.push({
      round, stored, ms: out.map((o) => o.ms),
      accepted: out.filter((o) => !o.error).length,
      full: out.filter((o) => o.error === "full").length,
      other: out.flatMap((o) => (o.error && o.error !== "full" ? [o.error] : [])),
    });
  }
} finally {
  const db = clients[0];
  if (db) {
    await db.query("delete from auth.users where id = any($1)", [users]); // araç ve rezervasyonlar birlikte silinir
    await db.query("delete from public.lots where id=$1", [lot]);
  }
  await Promise.all(clients.map((c) => c.end()));
}
const overbooked = rounds.filter((r) => r.stored > CAPACITY).length;
const exact = rounds.filter((r) => r.stored === CAPACITY && r.accepted === CAPACITY && !r.other.length).length;
const at = new Date().toISOString();
const file = `docs/olcum/rezervasyon-${at.slice(0, 19).replaceAll(":", "")}.json`;
writeFileSync(file, JSON.stringify({ at, clients: CLIENTS, capacity: CAPACITY, requests: CLIENTS * rounds.length, overbooked, exact, rounds }, null, 1));
console.log(`${rounds.length} tur × ${CLIENTS} eşzamanlı istek, kapasite ${CAPACITY}: fazla rezervasyon ${overbooked} tur, tam kapasite ${exact} tur, beklenmeyen hata ${rounds.flatMap((r) => r.other).length}. → ${file}`);
if (overbooked || exact !== ROUNDS) process.exitCode = 1;
