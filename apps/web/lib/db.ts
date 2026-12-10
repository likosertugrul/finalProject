import { createClient } from "@supabase/supabase-js";
import type { OccupancySource, VehicleType } from "@parknet/core";

// Panel veritabanına giriş yapan kişinin yetkisiyle bağlanır; kuralları RLS ve fonksiyonlar uygular.
export const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://localhost", process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "-");

export type Capacity = { type: VehicleType; capacity: number; walk_in_reserved: number; hourly_kurus: number | null };
export type Occupancy = { type: VehicleType; free: number; source: OccupancySource; measured_at: string | null; heartbeat_at: string | null };
export type Lot = {
  id: string; name: string; address: string; lat: number; lng: number; opens_at: string | null; closes_at: string | null;
  max_height_cm: number | null; grace_minutes: number; cancel_before_minutes: number; status: "pending" | "approved" | "rejected";
  is_simulated: boolean; created_at: string; lot_capacities: Capacity[];
};
export type Booking = { id: string; type: VehicleType; plate: string; status: "booked" | "checked_in"; price_kurus: number; from: Date; to: Date };
export type ApiKey = { id: string; source: OccupancySource; prefix: string; created_at: string };
export type GateResult = { plate: string; type: VehicleType; ends_at: string; fee_kurus: number | null; counted: boolean };

const LOT = "id,name,address,lat,lng,opens_at,closes_at,max_height_cm,grace_minutes,cancel_before_minutes,status,is_simulated,created_at,lot_capacities(type,capacity,walk_in_reserved,hourly_kurus)";
/** Supabase hatayı döndürür, fırlatmaz */
async function ok<T>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await q;
  if (error) throw error;
  return data as T;
}
export const myLots = (user: string) => ok<Lot[]>(db.from("lots").select(LOT).eq("owner_id", user).order("name"));
export const reviewList = () => ok<Lot[]>(db.from("lots").select(LOT).is("ispark_id", null).order("created_at", { ascending: false }));
export const isAdmin = () => ok<boolean>(db.rpc("is_admin"));
export const occupancy = (lot: string) => ok<Occupancy[]>(db.from("lot_occupancy").select("type,free,source,measured_at,heartbeat_at").eq("lot_id", lot));
export async function bookings(lot: string): Promise<Booking[]> {
  const rows = await ok<(Omit<Booking, "from" | "to"> & { during: string })[]>(
    db.from("reservations").select("id,type,plate,status,price_kurus,during").eq("lot_id", lot).in("status", ["booked", "checked_in"]).limit(500));
  return rows.map(({ during, ...r }) => {
    // ["2026-12-10 03:00:00+00","2026-12-10 05:00:00+00")
    const [from, to] = during.replace(/[[\]()"]/g, "").split(",").map((s) => new Date(s.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00")));
    return { ...r, from, to };
  }).sort((a, b) => a.from.getTime() - b.from.getTime());
}
export const setFree = (lot: string, type: VehicleType, free: number | null, delta: number | null) =>
  ok(db.rpc("owner_set_occupancy", { p_lot: lot, p_type: type, p_free: free, p_delta: delta }));
export const gate = (lot: string, out: boolean, by: { code: string } | { plate: string }) =>
  ok<GateResult>(db.rpc("gate", { p_lot: lot, p_out: out, p_code: "code" in by ? by.code : null, p_plate: "plate" in by ? by.plate : null }));
export const review = (lot: string, approve: boolean) => ok(db.rpc("review_lot", { p_lot: lot, p_approve: approve }));
export const apiKeys = (lot: string) => ok<ApiKey[]>(db.from("lot_api_keys").select("id,source,prefix,created_at").eq("lot_id", lot).is("revoked_at", null).order("created_at"));
export const createKey = (lot: string, source: OccupancySource) => ok<string>(db.rpc("create_lot_key", { p_lot: lot, p_source: source }));
export const revokeKey = (id: string) => ok(db.rpc("revoke_lot_key", { p_key: id }));

type Editable = Pick<Lot, "name" | "address" | "opens_at" | "closes_at" | "max_height_cm" | "grace_minutes" | "cancel_before_minutes">;
export async function saveLot(id: string | null, owner: string, lot: Editable, place: { lat: number; lng: number }, caps: Capacity[]) {
  // Konum sonradan değişmez; veritabanı da buna izin vermez
  if (id) await ok(db.from("lots").update(lot).eq("id", id));
  else id = (await ok<{ id: string }>(db.from("lots").insert({ ...lot, ...place, owner_id: owner }).select("id").single())).id;
  if (caps.length) await ok(db.from("lot_capacities").upsert(caps.map((c) => ({ ...c, lot_id: id }))));
  return id;
}

const MESSAGES: Record<string, string> = {
  no_valid_reservation: "Bu saat için geçerli rezervasyon bulunamadı. Giriş, rezervasyondan 15 dakika önce açılır.",
  not_parked: "İçeride bu kodla ya da plakayla kayıtlı araç yok.",
  member_already_parked: "Bu üyelik şu anda başka bir otoparkta kullanılıyor.",
  bad_free: "Boş yer sayısı kapasiteden büyük olamaz.",
  count_first: "Önce boş yer sayısını gir.",
  forbidden: "Bu otopark için yetkin yok.",
  invalid_credentials: "E-posta ya da şifre yanlış.",
  user_already_exists: "Bu e-postayla bir hesap var. Giriş yap.",
  weak_password: "Şifre en az 6 karakter olmalı.",
  email_address_invalid: "E-posta adresini kontrol et.",
  email_not_confirmed: "E-postana gelen bağlantıyla hesabını onayla, sonra giriş yap.",
  over_email_send_rate_limit: "Çok fazla e-posta gönderildi. Birkaç dakika sonra yeniden dene.",
  "22P02": "Bu bir ParkNet giriş kodu değil.",
  "23514": "Değerlerden biri sınırların dışında. Saatleri, yüksekliği ve kapasiteleri kontrol et.",
};
export function explain(e: unknown) {
  const { code, message } = (e ?? {}) as { code?: string; message?: string };
  return MESSAGES[message ?? ""] ?? MESSAGES[code ?? ""] ?? "İşlem tamamlanamadı. Bağlantını kontrol edip yeniden dene.";
}
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", ...o });
const clock = fmt({ hour: "2-digit", minute: "2-digit" }), day = fmt({ day: "numeric", month: "short" }), key = fmt({ dateStyle: "short" });
export const formatClock = (d: Date | string) => clock.format(new Date(d));
export const formatDay = (d: Date | string) => (key.format(new Date(d)) === key.format(new Date()) ? "Bugün" : day.format(new Date(d)));
