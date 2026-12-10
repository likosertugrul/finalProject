import type { OccupancySource } from "./types.ts";

/**
 * Dakika cinsinden başlangıç eşikleri: `live`e kadar canlı, `stale`den sonra sayı gizli.
 * Ölçülmüş değerler değildir; Faz 10'da ayarlanacak.
 */
export const THRESHOLDS: Record<OccupancySource, { live: number; stale: number }> = {
  automatic: { live: 2, stale: 15 },
  camera: { live: 3, stale: 15 },
  ispark: { live: 5, stale: 30 },
  manual: { live: 5, stale: 60 },
};

export type Reading = {
  capacity: number;
  free: number | null;
  /** Yolda olan rezervasyonlar: sayaç bu yerleri hâlâ boş görür */
  held?: number;
  source: OccupancySource | null;
  measuredAt: string | null;
  heartbeatAt?: string | null;
};
export type Confidence =
  | { level: "live" | "aging"; free: number; ageMinutes: number; score: number }
  | { level: "unknown"; free: null; ageMinutes: number | null; score: 0 };

/** Boş yer sayısı ve güveni. Veri eskiyse ya da tutarsızsa sayı hiç dönmez. */
export function assess(r: Reading, now: Date): Confidence {
  if (r.free === null || !r.source || !r.measuredAt) return { level: "unknown", free: null, ageMinutes: null, score: 0 };
  // Otomatik sistemde olay gelmemesi eskime değildir; sistemin ayakta olması yeter.
  const times = [Date.parse(r.measuredAt)];
  if (r.source === "automatic" && r.heartbeatAt) times.push(Date.parse(r.heartbeatAt));
  const ageMinutes = Math.max(0, (now.getTime() - Math.max(...times)) / 60_000);
  const { live, stale } = THRESHOLDS[r.source];
  const impossible = r.free < 0 || r.free > r.capacity;
  if (!Number.isFinite(ageMinutes) || ageMinutes > stale || impossible)
    return { level: "unknown", free: null, ageMinutes: Number.isFinite(ageMinutes) ? ageMinutes : null, score: 0 };
  // Sayaç, yoldaki rezervasyonlardan az yer gösteriyorsa iki kaynak çelişiyor: "canlı" denmez.
  const conflict = (r.held ?? 0) > r.free;
  return {
    level: ageMinutes <= live && !conflict ? "live" : "aging",
    free: Math.max(0, r.free - (r.held ?? 0)),
    ageMinutes,
    score: Math.round((1 - ageMinutes / stale) * (conflict ? 0.5 : 1) * 100) / 100,
  };
}

export function confidenceLabel(c: Confidence) {
  if (c.level === "live") return "Canlı";
  if (c.level === "unknown") return "Güncel veri yok";
  return `${Math.max(1, Math.round(c.ageMinutes))} dk önce güncellendi`;
}
