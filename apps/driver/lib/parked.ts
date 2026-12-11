import { Capacitor, registerPlugin } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";

/** Tek kod, iki ortam: Android'de kayıt yerel eklentide, web'de tarayıcıda durur. */
export type Parked = {
  id: string;
  lat: number;
  lng: number;
  accuracyM: number | null;
  trigger: "bluetooth" | "activity" | "manual";
  parkedAt: number;
  locationAt: number;
  floor: string;
  space: string;
};
export type Device = { address: string; name: string };
type Permission = "location" | "background" | "bluetooth" | "activity" | "notifications";
type ParkPlugin = {
  ensure(o: { permission: Permission }): Promise<{ granted: boolean }>;
  status(): Promise<{ carName: string | null; activityOn: boolean; background: boolean }>;
  pairedDevices(): Promise<{ devices: Device[] }>;
  setCar(o: Partial<Device>): Promise<void>;
  setActivity(o: { on: boolean }): Promise<{ on: boolean }>;
  getParked(): Promise<{ parked: Parked | null }>;
  setParked(o: { parked?: Parked }): Promise<void>;
};
export const Park = registerPlugin<ParkPlugin>("Park");
export const isAndroid = () => Capacitor.getPlatform() === "android";
/** Web sürümünden Android uygulamasına geçiş (apps/web/public/ParkNet.apk) */
export const APK_URL = "https://parknet.likosertugrul.com/ParkNet.apk";

const KEY = "parknet.parked";
export async function getParked(): Promise<Parked | null> {
  if (isAndroid()) return (await Park.getParked()).parked;
  const s = localStorage.getItem(KEY);
  return s ? JSON.parse(s) : null;
}
export async function setParked(p: Parked | null) {
  if (isAndroid()) return Park.setParked(p ? { parked: p } : {});
  if (p) localStorage.setItem(KEY, JSON.stringify(p));
  else localStorage.removeItem(KEY);
}

export async function currentPlace() {
  const { coords, timestamp } = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 12_000 });
  return { lat: coords.latitude, lng: coords.longitude, accuracyM: coords.accuracy, at: timestamp };
}
export async function parkHere(): Promise<Parked> {
  const { at, ...p } = await currentPlace();
  const parked: Parked = { ...p, id: crypto.randomUUID(), trigger: "manual", parkedAt: Date.now(), locationAt: at, floor: "", space: "" };
  await setParked(parked);
  return parked;
}
