/**
 * İSPARK aktarıcısı. İBB'nin servisi yurt dışından gelen bağlantıya yanıt vermiyor; veritabanı (Supabase, Mumbai)
 * bu adresi iki dakikada bir çağırır (supabase/migrations/0008_ispark_relay.sql). Vercel bölgesi: Frankfurt.
 * Yalnızca herkese açık veriyi aktarır, anahtar tutmaz. Tek çağrıda liste ve bütün detaylar döner:
 * her otoparka detaydan updateDate, tariff, address eklenir (detay alınamazsa bu alanlar null).
 */
import { isCarLot } from "@parknet/core";

export const maxDuration = 60;
const API = "https://api.ibb.gov.tr/ispark";
type Park = { parkID: number; parkName: string; capacity: number; lat: string; lng: string };
type Detail = { updateDate: string | null; tariff: string | null; address: string | null };

async function get<T>(path: string): Promise<T> {
  const r = await fetch(`${API}/${path}`, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json() as Promise<T>;
}

export async function GET() {
  let all: Park[];
  try {
    all = await get<Park[]>("Park");
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
  const parks = all.filter((p) => p.capacity > 0 && Number(p.lat) && Number(p.lng) && isCarLot(p.parkName));
  const queue = [...parks];
  const out: (Park & Detail)[] = [];
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let p = queue.shift(); p; p = queue.shift()) {
        const d = await get<Detail[]>(`ParkDetay?id=${p.parkID}`).then((x) => x[0] ?? null, () => null);
        out.push({ ...p, updateDate: d?.updateDate ?? null, tariff: d?.tariff ?? null, address: d?.address ?? null });
      }
    }),
  );
  // Aynı dakikada gelen tekrarlar İBB'ye yeniden gitmesin
  return Response.json(out, { headers: { "cache-control": "public, s-maxage=60" } });
}
