import type { Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { syncReminders } from "./notify";
import { BODIES, type Body, type VehicleType } from "@parknet/core";
import { supabase } from "./lots";

export type Vehicle = { id: string; type: VehicleType; body: Body | null; plate: string; height_cm: number | null };
export type Reservation = {
  id: string; lot_name: string; address: string; lat: number; lng: number; is_simulated: boolean;
  type: VehicleType; plate: string; starts_at: string; ends_at: string; arrive_by: string; cancel_until: string;
  status: "booked" | "checked_in" | "completed" | "cancelled" | "no_show";
  price_kurus: number; fee_kurus: number | null; entry_code: string | null;
};

/** undefined: oturum henüz okunmadı */
export function useSession() {
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null);
  useEffect(() => {
    const sub = supabase?.auth.onAuthStateChange((_, s) => setSession(s));
    return () => sub?.data.subscription.unsubscribe();
  }, []);
  return session;
}

const MESSAGES: Record<string, string> = {
  full: "Bu saatlerde boş yer kalmadı. Başka bir saat ya da otopark seç.",
  too_tall: "Aracın bu otoparkın yükseklik sınırını aşıyor.",
  lot_closed: "Otopark seçtiğin saatlerin bir kısmında kapalı.",
  bad_time: "Başlangıç şimdiden sonra ve 30 gün içinde olmalı.",
  lot_not_bookable: "Bu otoparkta şu an yer ayrılamıyor.",
  type_not_accepted: "Bu otopark araç tipini kabul etmiyor.",
  vehicle_busy: "Bu araç için aynı saatlerde başka bir rezervasyonun var.",
  too_many: "En fazla 5 bekleyen rezervasyonun olabilir. Önce birini iptal et.",
  cannot_cancel: "İptal süresi geçti.",
  invalid_credentials: "E-posta ya da şifre yanlış.",
  user_already_exists: "Bu e-postayla bir hesap var. Giriş yap.",
  weak_password: "Şifre en az 6 karakter olmalı.",
  email_address_invalid: "E-posta adresini kontrol et.",
  email_not_confirmed: "E-postana gelen bağlantıyla hesabını onayla, sonra giriş yap.",
  over_email_send_rate_limit: "Çok fazla kayıt denendi. Bir süre sonra yeniden dene.",
  "23505": "Bu plaka zaten kayıtlı.",
  "23514": "Plakayı 34 ABC 123 biçiminde, yüksekliği 50–500 cm arasında yaz.",
};
export function explain(e: unknown) {
  const { code, message } = (e ?? {}) as { code?: string; message?: string };
  return MESSAGES[message ?? ""] ?? MESSAGES[code ?? ""] ?? "İşlem tamamlanamadı. Bağlantını kontrol edip yeniden dene.";
}

const db = () => {
  if (!supabase) throw new Error("not_configured");
  return supabase;
};
export async function loadVehicles() {
  const { data, error } = await db().from("vehicles").select("id,type,body,plate,height_cm").order("created_at");
  if (error) throw error;
  return data as Vehicle[];
}
export async function addVehicle(body: Body, plate: string, heightCm: number | null) {
  const { data, error } = await db().from("vehicles")
    .insert({ type: BODIES[body].type, body, plate: plate.replace(/\s/g, "").toUpperCase(), height_cm: heightCm }).select("id,type,body,plate,height_cm").single();
  if (error) throw error;
  return data as Vehicle;
}
export async function loadReservations() {
  const { data, error } = await db().rpc("my_reservations");
  if (error) throw error;
  void syncReminders(data as Reservation[]);
  return data as Reservation[];
}
export async function lotRules(id: string) {
  const { data, error } = await db().from("lots").select("grace_minutes,cancel_before_minutes").eq("id", id).single();
  if (error) throw error;
  return data as { grace_minutes: number; cancel_before_minutes: number };
}
export async function book(lot: string, vehicle: string, from: Date, to: Date, key: string) {
  const { error } = await db().rpc("book", { p_lot: lot, p_vehicle: vehicle, p_from: from.toISOString(), p_to: to.toISOString(), p_key: key });
  if (error) throw error;
}
export async function cancelReservation(id: string) {
  const { error } = await db().rpc("cancel_reservation", { p_reservation: id });
  if (error) throw error;
}

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", ...o });
const clock = fmt({ hour: "2-digit", minute: "2-digit" }), day = fmt({ day: "numeric", month: "long", weekday: "long" });
export const formatClock = (d: string | Date) => clock.format(new Date(d));
export const formatDay = (d: string | Date) => day.format(new Date(d));
/** datetime-local alanı telefonun saat diliminden bağımsız olarak İstanbul saatidir (+03, yaz saati yok) */
export const toLocalInput = (d: Date) => new Date(d.getTime() + 3 * 3_600_000).toISOString().slice(0, 16);
export const fromLocalInput = (s: string) => new Date(`${s}:00+03:00`);
