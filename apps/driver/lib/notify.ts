import { LocalNotifications } from "@capacitor/local-notifications";
import { isAndroid } from "./parked";
import type { Reservation } from "./account";

/**
 * Rezervasyon hatırlatmaları telefonda zamanlanır: sunucu ve internet gerekmez, uygulama kapalıyken de gelir.
 * Web'de yoktur. Sunucudan gönderilen push (FCM) yapılmadı.
 */
const BEFORE_START = 15;
const BEFORE_END = 10;
const time = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" });

const idOf = (s: string) => {
  let h = 0;
  for (const c of s) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
  return Math.abs(h) % 2_000_000_000;
};

/** İzin, ilk rezervasyonda ve gerekçesi ekranda yazılıyken istenir. */
export async function askForReminders() {
  if (!isAndroid()) return;
  const { display } = await LocalNotifications.checkPermissions();
  if (display === "prompt" || display === "prompt-with-rationale") await LocalNotifications.requestPermissions();
}

/** Bekleyen hatırlatmaları güncel rezervasyon listesine göre baştan kurar (iptal edilen ya da biten düşer). */
export async function syncReminders(list: Reservation[]) {
  if (!isAndroid()) return;
  try {
    if ((await LocalNotifications.checkPermissions()).display !== "granted") return;
    const { notifications: pending } = await LocalNotifications.getPending();
    const ours = pending.filter((n) => n.extra?.kind === "reservation");
    if (ours.length) await LocalNotifications.cancel({ notifications: ours.map((n) => ({ id: n.id })) });
    const now = Date.now();
    const plan = list.flatMap((r) => {
      const start = new Date(r.starts_at).getTime(), end = new Date(r.ends_at).getTime();
      if (r.status === "booked" && start - BEFORE_START * 60_000 > now)
        return [{ id: idOf(r.id + "start"), at: start - BEFORE_START * 60_000, title: `${r.lot_name}: rezervasyonuna ${BEFORE_START} dakika var`, body: `Yerin saat ${time.format(new Date(r.arrive_by))} olana kadar tutulur. Girişte kodunu göster.` }];
      if (r.status === "checked_in" && end - BEFORE_END * 60_000 > now)
        return [{ id: idOf(r.id + "end"), at: end - BEFORE_END * 60_000, title: `Park süren ${BEFORE_END} dakika sonra doluyor`, body: `${r.lot_name}, çıkış saati ${time.format(new Date(end))}. Sonrası otoparkın tarifesiyle ücretlenir.` }];
      return [];
    });
    if (plan.length)
      await LocalNotifications.schedule({
        notifications: plan.map(({ at, ...n }) => ({ ...n, schedule: { at: new Date(at), allowWhileIdle: true }, extra: { kind: "reservation" } })),
      });
  } catch {
    // Hatırlatma kurulamazsa rezervasyon yine geçerlidir; ekranda zaten görünür.
  }
}
