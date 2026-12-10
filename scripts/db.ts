import pg from "pg";

/** Bağlantı koparsa (uyku, internet kesintisi) sonsuza kadar beklemez, hata verir. */
export async function openDb() {
  process.loadEnvFile(".env.local");
  const db = new pg.Client({
    connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false },
    keepAlive: true, connectionTimeoutMillis: 15_000, query_timeout: 45_000,
  });
  db.on("error", () => {}); // boştayken kopma süreci düşürmesin; sıradaki sorgu zaten hata verir
  await db.connect();
  return db;
}
/** Kopmuş bağlantıyı kapatmak da takılabilir */
export const closeDb = (db: pg.Client) => Promise.race([db.end().catch(() => {}), new Promise((r) => setTimeout(r, 3_000))]);
