import { assess, type OccupancySource } from "@parknet/core";
import { db } from "./db";

/** Tanıtım sayfasındaki asfalt şerit: Şişli çevresindeki gerçek otoparkların şu anki sayıları. */
export const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://parknet-app.vercel.app";
const CENTER = { lat: 41.0602, lng: 28.9877 };

export type FloorLot = {
  id: string; name: string; is_simulated: boolean; is_ispark: boolean; distance_m: number;
  capacity: number; free: number | null; held: number; source: OccupancySource | null; measured_at: string | null; heartbeat_at: string | null;
};

export async function loadFloor(): Promise<FloorLot[]> {
  const { data, error } = await db.rpc("nearby_lots", { p_lat: CENTER.lat, p_lng: CENTER.lng, p_type: "car", p_radius_m: 5000 });
  if (error) throw error;
  return data as FloorLot[];
}

export const reading = (l: FloorLot) => ({
  capacity: l.capacity, free: l.free, held: l.held, source: l.source, measuredAt: l.measured_at, heartbeatAt: l.heartbeat_at,
});

/** En yakınlar; varsa eskiyen ve güncel olmayandan birer örnek de girer ki üç görünüş yan yana görülsün. */
export function pick(all: FloorLot[], now: Date, n = 7) {
  const sorted = [...all].sort((a, b) => a.distance_m - b.distance_m);
  const first = (level: string) => sorted.find((l) => assess(reading(l), now).level === level);
  const chosen = new Set([first("aging"), first("unknown")].filter((l): l is FloorLot => !!l));
  for (const l of sorted) if (chosen.size < n) chosen.add(l);
  return sorted.filter((l) => chosen.has(l));
}
