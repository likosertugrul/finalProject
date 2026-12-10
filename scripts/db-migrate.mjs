#!/usr/bin/env node
/**
 * supabase/migrations/*.sql dosyalarını sırayla uygular. Uygulananlar
 * public._migrations tablosunda tutulur; aynı dosya iki kez çalışmaz.
 *
 *   npm run db:migrate
 *
 * Gerekli: .env.local içinde SUPABASE_DB_URL (Supabase → Connect → Session pooler).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

process.loadEnvFile?.(".env.local");
const url = process.env.SUPABASE_DB_URL;
if (!url) {
  console.error(
    "SUPABASE_DB_URL boş. .env.local dosyasına Supabase bağlantı adresini ekleyin.",
  );
  process.exit(1);
}

const dir = join("supabase", "migrations");
const client = new pg.Client({
  connectionString: url,
  ssl: { rejectUnauthorized: false },
});
await client.connect();
try {
  await client.query(`create table if not exists public._migrations (
    name text primary key, applied_at timestamptz not null default now())`);
  await client.query(
    "alter table public._migrations enable row level security",
  );
  const done = new Set(
    (await client.query("select name from public._migrations")).rows.map(
      (r) => r.name,
    ),
  );
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  let applied = 0;
  for (const file of files) {
    if (done.has(file)) continue;
    process.stdout.write(`→ ${file} ... `);
    await client.query("begin");
    try {
      await client.query(readFileSync(join(dir, file), "utf8"));
      await client.query("insert into public._migrations (name) values ($1)", [
        file,
      ]);
      await client.query("commit");
      console.log("tamam");
      applied++;
    } catch (e) {
      await client.query("rollback");
      console.log("HATA");
      throw e;
    }
  }
  console.log(
    applied ? `${applied} migration uygulandı.` : "Veritabanı güncel.",
  );
} finally {
  await client.end();
}
