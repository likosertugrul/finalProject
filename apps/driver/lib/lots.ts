import { createClient } from "@supabase/supabase-js";
import { isCarLot, parseIsparkDate, type Reading, type VehicleType } from "@parknet/core";

export type Lot = Reading & {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  distanceM: number;
  hours: string;
  maxHeightCm: number | null;
  hourlyKurus: number | null;
  tariff: string | null;
  isIspark: boolean;
  isSimulated: boolean;
};
export type Place = { lat: number; lng: number };

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const supabase = url && key ? createClient(url, key) : null;

export function distanceM(a: Place, b: Place) {
  const r = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(h));
}

export const RADIUS_M = 4000;

export async function loadLots(at: Place, type: VehicleType): Promise<Lot[]> {
  if (!supabase) return type === "car" ? loadIspark(at) : [];
  const { data, error } = await supabase.rpc("nearby_lots", { p_lat: at.lat, p_lng: at.lng, p_type: type, p_radius_m: RADIUS_M });
  if (error) throw error;
  return data.map((l: Record<string, never>) => ({
    id: l.id, name: l.name, address: l.address, lat: l.lat, lng: l.lng, distanceM: l.distance_m,
    hours: l.opens_at ? `${String(l.opens_at).slice(0, 5)} – ${String(l.closes_at).slice(0, 5)}` : "24 saat",
    maxHeightCm: l.max_height_cm, hourlyKurus: l.hourly_kurus, tariff: l.tariff, isIspark: l.is_ispark, isSimulated: l.is_simulated,
    capacity: l.capacity, free: l.free, held: l.held, source: l.source, measuredAt: l.measured_at, heartbeatAt: l.heartbeat_at,
  }));
}

/* Supabase ayarlı değilken: İBB açık verisi doğrudan okunur (yalnızca otomobil, rezervasyonsuz). */
type Park = { parkID: number; parkName: string; lat: string; lng: string; capacity: number; emptyCapacity: number; workHours: string; district: string };
const API = "https://api.ibb.gov.tr/ispark";
async function get<T>(path: string): Promise<T> {
  const r = await fetch(`${API}/${path}`, { signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`İSPARK ${r.status}`);
  return r.json();
}
async function loadIspark(at: Place): Promise<Lot[]> {
  const near = (await get<Park[]>("Park"))
    .filter((p) => p.capacity > 0 && Number(p.lat) && Number(p.lng) && isCarLot(p.parkName))
    .map((p) => ({ p, d: distanceM(at, { lat: Number(p.lat), lng: Number(p.lng) }) }))
    .filter((x) => x.d <= RADIUS_M)
    .sort((a, b) => a.d - b.d)
    .slice(0, 30);
  return Promise.all(
    near.map(async ({ p, d }) => {
      const detail = await get<{ updateDate: string | null; tariff: string | null; address: string | null }[]>(`ParkDetay?id=${p.parkID}`)
        .then((x) => x[0], () => undefined);
      return {
        id: `ispark-${p.parkID}`, name: p.parkName, address: detail?.address || p.district, lat: Number(p.lat), lng: Number(p.lng), distanceM: d,
        hours: p.workHours, maxHeightCm: null, hourlyKurus: null, tariff: detail?.tariff || null, isIspark: true, isSimulated: false,
        capacity: p.capacity, free: p.emptyCapacity, source: "ispark" as const, measuredAt: parseIsparkDate(detail?.updateDate),
      };
    }),
  );
}

/** Nominatim kuralı: yazarken öneri yok, yalnızca gönderince tek istek. */
export async function findPlace(q: string): Promise<Place | null> {
  const p = new URLSearchParams({ q, format: "json", limit: "1", countrycodes: "tr", viewbox: "27.9,41.6,29.95,40.75", bounded: "1" });
  const r = await fetch(`https://nominatim.openstreetmap.org/search?${p}`, { signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error("search");
  const [hit] = await r.json();
  return hit ? { lat: Number(hit.lat), lng: Number(hit.lon) } : null;
}

export const formatDistance = (m: number) =>
  m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} km`;
