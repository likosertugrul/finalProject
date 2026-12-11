/** Migration'ları yerel Postgres'te (PGlite) çalıştırır. Tek bağlantıdır: eşzamanlılığı KANITLAMAZ. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { before, beforeEach, afterEach, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { postgis } from "@electric-sql/pglite-postgis";

const U = { driver: "00000000-0000-4000-8000-000000000001", owner: "00000000-0000-4000-8000-000000000002", other: "00000000-0000-4000-8000-000000000003", admin: "00000000-0000-4000-8000-000000000004" };
const LOT = "00000000-0000-4000-8000-0000000000a1";
const CAR = "00000000-0000-4000-8000-0000000000c1";
let db: PGlite;
const q = async (sql: string, args: unknown[] = []) => (await db.query<Record<string, any>>(sql, args)).rows;
async function as(role: "anon" | "authenticated" | "service_role", uid = "") {
  await db.exec(`reset role; select set_config('t.uid','${uid}',false), set_config('t.role','${role}',false); set role ${role}`);
}
const root = () => db.exec("reset role; select set_config('t.uid','',false), set_config('t.role','',false)");
/** Hata işlemi bozmasın diye savepoint içinde dener */
async function fails(sql: string, args: unknown[], pattern: RegExp) {
  await db.exec("savepoint s");
  await assert.rejects(q(sql, args), pattern);
  await db.exec("rollback to savepoint s");
}
const book = (from: string, to: string, user = U.driver, car = CAR, key = crypto.randomUUID()) =>
  q(`select * from public.create_reservation($1,$2,$3,now()+$4::interval,now()+$5::interval,$6)`, [user, LOT, car, from, to, key]);
const bookFails = (from: string, to: string, p: RegExp) =>
  fails(`select public.create_reservation($1,$2,$3,now()+$4::interval,now()+$5::interval,gen_random_uuid())`, [U.driver, LOT, CAR, from, to], p);

before(async () => {
  db = await PGlite.create({ extensions: { postgis } });
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true),'')::uuid $$;
    create function auth.role() returns text language sql stable as $$ select nullif(current_setting('t.role', true),'') $$;
    grant usage on schema auth to anon, authenticated, service_role;`);
  for (const f of readdirSync("supabase/migrations").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"));
  for (const id of Object.values(U)) await q("insert into auth.users values ($1)", [id]);
  await db.exec(`insert into public.admins values ('${U.admin}');
    insert into public.lots (id, owner_id, name, lat, lng, status, max_height_cm) values ('${LOT}','${U.owner}','Deneme',41.0,29.0,'approved',200);
    insert into public.lot_capacities values ('${LOT}','car',2,0,5000), ('${LOT}','van',1,0,8000);
    insert into public.vehicles (id,user_id,type,plate,height_cm) values ('${CAR}','${U.driver}','car','34ABC123',150);`);
});
beforeEach(async () => { await root(); await db.exec("begin"); });
afterEach(async () => { await db.exec("rollback"); await root(); });

test("kapasite en yüksek eşzamanlı doluluğa göre dolar", async () => {
  await book("1 hour", "2 hours");
  await book("3 hours", "4 hours");
  await book("1 hour", "4 hours"); // iki kayda değiyor ama aynı anda en çok 1 araç var
  await bookFails("1 hour", "2 hours", /full/);
  await book("2 hours", "3 hours"); // uçlar değiyor, çakışmıyor
});
test("aynı idempotency anahtarı tek kayıt üretir", async () => {
  const key = crypto.randomUUID();
  const [a] = await book("1 hour", "2 hours", U.driver, CAR, key);
  const [b] = await book("1 hour", "2 hours", U.driver, CAR, key);
  assert.equal(a.id, b.id);
  assert.equal(a.price_kurus, 5000);
});
test("rezervasyonsuz gelenlere ayrılan yer, yükseklik ve başkasının aracı", async () => {
  await q("update public.lot_capacities set walk_in_reserved=2 where lot_id=$1 and type='car'", [LOT]);
  await bookFails("1 hour", "2 hours", /full/);
  await fails("select public.create_reservation($1,$2,$3,now()+interval '1 hour',now()+interval '2 hours',gen_random_uuid())", [U.other, LOT, CAR], /vehicle_not_found/);
  await q("update public.vehicles set height_cm=210 where id=$1", [CAR]);
  await bookFails("1 hour", "2 hours", /too_tall/);
});
test("toleransı dolan rezervasyon yer tutmaz ve no_show olur", async () => {
  for (let i = 0; i < 2; i++) await book("0 minutes", "3 hours");
  await q("update public.reservations set during=tstzrange(now()-interval '20 minutes', now()+interval '2 hours')");
  await book("30 minutes", "1 hour");
  const [{ n }] = await q("select public.expire_no_shows() n");
  assert.equal(n, 2);
});
test("giriş ve çıkış: yalnızca otopark sahibi, kod tek kullanımlık", async () => {
  const [r] = await book("0 minutes", "1 hour");
  await as("authenticated", U.other);
  await fails("select public.check_in($1,$2)", [LOT, r.entry_code], /forbidden/);
  await as("authenticated", U.owner);
  await q("select public.check_in($1,$2)", [LOT, r.entry_code]);
  await fails("select public.check_in($1,$2)", [LOT, r.entry_code], /no_valid_reservation/);
  const [{ fee }] = await q("select public.check_out($1,$2) fee", [LOT, r.entry_code]);
  assert.equal(fee, 5000);
});
test("üye aynı anda iki yere park edemez; sınır içinde ücret yok", async () => {
  await q("insert into public.memberships (user_id,vehicle_id,ends_at,price_kurus) values ($1,$2,now()+interval '30 days',100)", [U.driver, CAR]);
  const [a] = await book("0 minutes", "1 hour");
  const [b] = await book("0 minutes", "1 hour");
  await as("authenticated", U.owner);
  await q("select public.check_in($1,$2)", [LOT, a.entry_code]);
  await fails("select public.check_in($1,$2)", [LOT, b.entry_code], /member_already_parked/);
  assert.equal((await q("select public.check_out($1,$2) fee", [LOT, a.entry_code]))[0].fee, 0);
});
test("doluluk: tekrar, sıra dışı olay ve fark", async () => {
  const rec = (free: number | null, delta: number | null, at: string, id: string) =>
    q("select public.record_occupancy($1,'car','automatic',$2,$3,now()-$4::interval,$5)", [LOT, free, delta, at, id]);
  const free = async () => (await q("select free from public.lot_occupancy where lot_id=$1 and type='car'", [LOT]))[0].free;
  await rec(2, null, "5 minutes", "a");
  await rec(null, -1, "4 minutes", "b");
  await rec(null, -1, "4 minutes", "b");
  assert.equal(await free(), 1);
  await rec(null, -1, "9 minutes", "c");
  await rec(0, null, "8 minutes", "d");
  assert.equal(await free(), 1);
});
test("RLS: anonim yazamaz, başka sahip ve sürücü sınırları", async () => {
  await book("1 hour", "2 hours");
  await q("insert into public.parked_locations (id,user_id,lat,lng,trigger,parked_at) values (gen_random_uuid(),$1,41,29,'manual',now())", [U.driver]);
  await as("anon");
  assert.equal((await q("select id from public.lots")).length, 1);
  await fails("insert into public.lots (name,lat,lng) values ('x1',1,1)", [], /permission denied/);
  await fails("select * from public.vehicles", [], /permission denied/);
  await fails("select public.record_occupancy($1,'car','manual',1,null,now())", [LOT], /permission denied/);
  await as("authenticated", U.other);
  assert.equal((await q("select id from public.reservations")).length, 0);
  assert.equal((await q("update public.lots set name='calinti' returning id")).length, 0);
  await fails("select public.owner_set_occupancy($1,'car',1,null)", [LOT], /forbidden/);
  await fails("select public.create_reservation($1,$2,$3,now(),now(),gen_random_uuid())", [U.driver, LOT, CAR], /permission denied/);
  await fails("insert into public.admins values ($1)", [U.other], /permission denied/);
  await as("authenticated", U.owner);
  assert.equal((await q("select id from public.reservations")).length, 1);
  await fails("select entry_code from public.reservations", [], /permission denied/);
  await fails("update public.lots set status='approved'", [], /permission denied/);
  await as("authenticated", U.admin);
  assert.equal((await q("select id from public.parked_locations")).length, 0);
  await as("authenticated", U.driver);
  assert.equal((await q("select id from public.parked_locations")).length, 1);
});
test("yakındakiler araç tipine ve yüksekliğe göre süzülür", async () => {
  await as("anon");
  const near = (type: string, h: number | null, lat = 41.001) => q("select * from public.nearby_lots($1,29.0,$2,$3)", [lat, type, h]);
  const [l] = await near("car", null);
  assert.ok(l.distance_m > 100 && l.distance_m < 125);
  assert.equal((await near("truck", null)).length, 0);
  assert.equal((await near("van", 220)).length, 0);
  assert.equal((await near("car", null, 41.5)).length, 0);
});
test("sürücü kendi adına yer ayırır; aynı araç aynı saatte iki yere ayıramaz", async () => {
  const mine = "select public.book($1,$2,now()+$3::interval,now()+$4::interval,$5) id";
  const key = crypto.randomUUID();
  await as("anon");
  await fails(mine, [LOT, CAR, "1 hour", "2 hours", key], /permission denied/);
  await as("authenticated", U.other);
  await fails(mine, [LOT, CAR, "1 hour", "2 hours", key], /vehicle_not_found/);
  await as("authenticated", U.driver);
  const [a] = await q(mine, [LOT, CAR, "1 hour", "2 hours", key]);
  const [b] = await q(mine, [LOT, CAR, "1 hour", "2 hours", key]);
  assert.equal(a.id, b.id);
  await fails(mine, [LOT, CAR, "90 minutes", "3 hours", crypto.randomUUID()], /vehicle_busy/);
  await fails(mine, [LOT, CAR, "3 hours", "2 hours", crypto.randomUUID()], /bad_time/);
  for (let h = 2; h < 6; h++) await q(mine, [LOT, CAR, `${h} hours`, `${h + 1} hours`, crypto.randomUUID()]);
  await fails(mine, [LOT, CAR, "8 hours", "9 hours", crypto.randomUUID()], /too_many/);
  const list = await q("select * from public.my_reservations()");
  assert.equal(list.length, 5);
  assert.ok(list[0].entry_code);
  await q("select public.cancel_reservation($1)", [a.id]);
  assert.equal((await q("select entry_code from public.my_reservations() where id=$1", [a.id]))[0].entry_code, null);
  await as("authenticated", U.other);
  assert.equal((await q("select * from public.my_reservations()")).length, 0);
});
test("araç: kamyon ve kamyonette yükseklik zorunlu, gövde tipi ana tiple uyumlu", async () => {
  await as("authenticated", U.other);
  const add = "insert into public.vehicles (type,body,plate,height_cm) values ($1,$2,$3,$4)";
  await q(add, ["car", "suv", "34AA100", null]);
  await q(add, ["motorcycle", "motorcycle", "34AA101", null]);
  await fails(add, ["truck", "truck", "34AA102", null], /vehicles_height/);
  await fails(add, ["van", "panelvan", "34AA103", null], /vehicles_height/);
  await fails(add, ["car", "truck", "34AA104", null], /vehicles_body/);
  await q(add, ["truck", "truck", "34AA105", 320]);
});
test("kapı: plaka ya da kodla giriş-çıkış, elle sayılan yerde sayı değişir ama tazelenmez", async () => {
  await book("0 minutes", "1 hour");
  await q("insert into public.lot_occupancy values ($1,'car',2,'manual',now()-interval '40 minutes',null,now()-interval '40 minutes')", [LOT]);
  const occ = async () => (await q("select free, extract(epoch from now()-measured_at)::int age from public.lot_occupancy where lot_id=$1 and type='car'", [LOT]))[0];
  await as("authenticated", U.other);
  await fails("select public.gate($1,false,null,'34ABC123')", [LOT], /forbidden/);
  await as("authenticated", U.owner);
  await fails("select public.gate($1,true,null,'34ABC123')", [LOT], /not_parked/);
  const [a] = await q("select public.gate($1,false,null,'34 abc 123') g", [LOT]);
  assert.equal(a.g.plate, "34ABC123");
  assert.deepEqual(await occ(), { free: 1, age: 2400 });
  await fails("select public.gate($1,false,null,'34ABC123')", [LOT], /no_valid_reservation/);
  const [b] = await q("select public.gate($1,true,null,'34ABC123') g", [LOT]);
  assert.equal(b.g.fee_kurus, 5000);
  assert.deepEqual(await occ(), { free: 2, age: 2400 });
});
test("otopark anahtarı: yalnızca sahibi üretir, iptal edilince çalışmaz", async () => {
  await as("authenticated", U.other);
  await fails("select public.create_lot_key($1,'automatic')", [LOT], /forbidden/);
  await as("authenticated", U.owner);
  await fails("select public.create_lot_key($1,'manual')", [LOT], /check/);
  const [{ k }] = await q("select public.create_lot_key($1,'automatic') k", [LOT]);
  await fails("select key_hash from public.lot_api_keys", [], /permission denied/);
  const [{ id }] = await q("select id from public.lot_api_keys");
  await as("anon");
  await q("select public.ingest($1,'car',2)", [k]);
  await q("select public.ingest($1,'car',null,-1)", [k]);
  await q("select public.ingest($1)", [k]);
  await fails("select public.ingest('pn_yanlis','car',2)", [], /bad_key/);
  assert.deepEqual((await q("select free, source from public.lot_occupancy"))[0], { free: 1, source: "automatic" });
  await as("authenticated", U.other);
  await fails("select public.revoke_lot_key($1)", [id], /forbidden/);
  await as("authenticated", U.owner);
  await q("select public.revoke_lot_key($1)", [id]);
  await as("anon");
  await fails("select public.ingest($1,'car',2)", [k], /bad_key/);
});
test("panel: sahip otopark ekler ve düzenler, yönetici onaylayınca haritada çıkar", async () => {
  await as("authenticated", U.other);
  const [{ id }] = await q("insert into public.lots (owner_id,name,address,lat,lng,opens_at,closes_at,max_height_cm,grace_minutes,cancel_before_minutes) values ($1,'Yeni','Adres',41.2,29.2,null,null,null,15,30) returning id", [U.other]);
  const cap = "insert into public.lot_capacities (lot_id,type,capacity,walk_in_reserved,hourly_kurus) values ($1,'car',$2,0,5000) on conflict (lot_id,type) do update set lot_id=excluded.lot_id, type=excluded.type, capacity=excluded.capacity, walk_in_reserved=excluded.walk_in_reserved, hourly_kurus=excluded.hourly_kurus";
  await q(cap, [id, 10]);
  await q(cap, [id, 12]);
  await fails(cap, [LOT, 99], /row-level security/);
  await fails("update public.lots set lat=40 where id=$1", [id], /permission denied/);
  await fails("select public.review_lot($1,true)", [id], /forbidden/);
  const near = async () => (await q("select capacity from public.nearby_lots(41.2,29.2,'car')")).map((r) => r.capacity);
  await as("anon");
  assert.deepEqual(await near(), []);
  await as("authenticated", U.admin);
  await q("select public.review_lot($1,true)", [id]);
  await as("anon");
  assert.deepEqual(await near(), [12]);
});
test("uzun kesintiden sonra otomatik sayı, tam sayım gelmeden canlanmaz", async () => {
  const rec = (free: number | null, delta: number | null) => q("select public.record_occupancy($1,'car','automatic',$2,$3,now())", [LOT, free, delta]);
  const beat = async () => {
    await q("select public.record_heartbeat($1,'automatic')", [LOT]);
    return (await q("select heartbeat_at = now() fresh from public.lot_occupancy where lot_id=$1 and type='car'", [LOT]))[0].fresh;
  };
  const age = (m: number) => q("update public.lot_occupancy set measured_at=now()-make_interval(mins=>$1), heartbeat_at=now()-make_interval(mins=>$1), reset_at=now()-make_interval(mins=>$1)", [m]);
  await rec(2, null);
  await age(10);
  assert.equal(await beat(), true);
  await age(20);
  assert.equal(await beat(), false);
  await fails("select public.record_occupancy($1,'car','automatic',null,-1,now())", [LOT], /count_first/);
  await rec(1, null);
  assert.equal(await beat(), true);
  await rec(null, -1);
});
test("sunucu simülatörü: başlangıç sayımı, kesinti sonrası tam sayım, panel sayısına dokunmama", async () => {
  const SIM = "51300000-0000-4000-8000-000000000099";
  await q("insert into public.lots (id,name,lat,lng,status,is_simulated) values ($1,'Sim',41,29,'approved',true)", [SIM]);
  await q("insert into public.lot_capacities values ($1,'car',40,0,5000), ($1,'van',5,0,8000)", [SIM]);
  await q("insert into jobs.sim_lots values ($1,'automatic')", [SIM]);
  const occ = async () => (await q("select type, free, source from public.lot_occupancy where lot_id=$1 order by type", [SIM]));
  await q("select jobs.sim_tick()");
  assert.equal((await occ()).length, 2);
  await q("update public.lot_occupancy set measured_at=now()-interval '1 hour', heartbeat_at=now()-interval '1 hour', reset_at=now()-interval '1 hour' where lot_id=$1", [SIM]);
  await q("select jobs.sim_tick()"); // count_first hatası vermeden tam sayımla canlanır
  assert.equal((await q("select count(*)::int n from public.lot_occupancy where lot_id=$1 and measured_at > now()-interval '1 minute'", [SIM]))[0].n, 2);
  for (let i = 0; i < 20; i++) await q("select jobs.sim_tick()");
  for (const r of await occ()) assert.ok(r.free >= 0 && r.free <= (r.type === "car" ? 40 : 5));
  await q("update jobs.sim_lots set source='manual' where lot_id=$1", [SIM]);
  await q("select public.record_occupancy($1,'car','manual',17,null,now())", [SIM]);
  await q("select jobs.sim_tick()");
  assert.equal((await occ()).find((r) => r.type === "car")!.free, 17);
});
test("sunucuda İSPARK: otomobil dışı otopark elenir, saatsiz sayı ölçüm sayılmaz", async () => {
  const list = [
    { parkID: 901, parkName: "DENEME KATLI OTOPARKI", district: "ŞİŞLİ", lat: "41.05", lng: "28.99", capacity: 100, emptyCapacity: 37, workHours: "08:00-22:00" },
    { parkID: 902, parkName: "DENEME TIR PARKI", district: "TUZLA", lat: "40.8", lng: "29.3", capacity: 50, emptyCapacity: 10, workHours: "24 Saat" },
    { parkID: 903, parkName: "DENEME AÇIK", district: "KADIKÖY", lat: "40.99", lng: "29.03", capacity: 30, emptyCapacity: 1, workHours: "24 Saat" },
  ];
  const ids = (await q("select jobs.ispark_apply_list($1::jsonb) id", [JSON.stringify(list)])).map((r) => r.id).sort();
  assert.deepEqual(ids, [901, 903]);
  const lot = async (p: number) => (await q("select l.opens_at, l.address, o.free, o.measured_at from public.lots l left join public.lot_occupancy o on o.lot_id=l.id where l.ispark_id=$1", [p]))[0];
  assert.equal((await lot(901)).opens_at, "08:00:00");
  await q("select jobs.ispark_apply_detail(901, $1::jsonb)", [JSON.stringify([{ updateDate: "10.12.2026 01:00:02", tariff: "1 saat 50 TL", address: "Halaskargazi Cd." }])]);
  await q("select jobs.ispark_apply_detail(903, $1::jsonb)", [JSON.stringify([{ updateDate: null, tariff: null, address: null }])]);
  const a = await lot(901);
  assert.equal(a.free, 37);
  assert.equal(new Date(a.measured_at).toISOString(), "2026-12-09T22:00:02.000Z");
  assert.equal(a.address, "Halaskargazi Cd.");
  assert.equal((await lot(903)).free, null);
});
test("İSPARK aktarıcısının birleşik yanıtı tek seferde işlenir", async () => {
  const body = [
    { parkID: 911, parkName: "AKTARICI KATLI", district: "BEŞİKTAŞ", lat: "41.04", lng: "29.0", capacity: 60, emptyCapacity: 12, workHours: "24 Saat", updateDate: "11.12.2026 03:30:00", tariff: null, address: "Barbaros Blv." },
    { parkID: 912, parkName: "AKTARICI AÇIK", district: "ÜSKÜDAR", lat: "41.02", lng: "29.01", capacity: 20, emptyCapacity: 1, workHours: "24 Saat", updateDate: null, tariff: null, address: null },
  ];
  assert.equal((await q("select jobs.ispark_apply($1::jsonb) n", [JSON.stringify(body)]))[0].n, 2);
  const o = await q("select l.ispark_id, o.free, o.measured_at from public.lots l left join public.lot_occupancy o on o.lot_id=l.id where l.ispark_id in (911,912) order by 1");
  assert.equal(o[0].free, 12);
  assert.equal(new Date(o[0].measured_at).toISOString(), "2026-12-11T00:30:00.000Z");
  assert.equal(o[1].free, null);
});
