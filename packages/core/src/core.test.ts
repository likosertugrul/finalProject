import assert from "node:assert/strict";
import { test } from "node:test";
import { assess, confidenceLabel, isCarLot, parseIsparkDate, priceKurus, type Reading } from "./index.ts";

const now = new Date("2026-12-10T12:00:00Z");
const ago = (m: number) => new Date(now.getTime() - m * 60_000).toISOString();
const base: Reading = { capacity: 50, free: 12, source: "automatic", measuredAt: ago(1) };

test("taze veri canlı, eskiyen etiketli, eski olan sayısız", () => {
  assert.equal(assess(base, now).level, "live");
  const aging = assess({ ...base, measuredAt: ago(10) }, now);
  assert.equal(aging.level, "aging");
  assert.equal(confidenceLabel(aging), "10 dk önce güncellendi");
  assert.equal(assess({ ...base, measuredAt: ago(16) }, now).free, null);
});
test("ölçüm zamanı olmayan sayı gösterilmez (İSPARK yer tutucusu)", () =>
  assert.equal(assess({ ...base, source: "ispark", free: 1, measuredAt: null }, now).free, null));
test("heartbeat yalnızca otomatik kaynağı taze tutar", () => {
  assert.equal(assess({ ...base, measuredAt: ago(300), heartbeatAt: ago(1) }, now).level, "live");
  assert.equal(assess({ ...base, source: "manual", measuredAt: ago(300), heartbeatAt: ago(1) }, now).level, "unknown");
});
test("yoldaki rezervasyon düşülür; çelişki canlı sayılmaz", () => {
  assert.equal(assess({ ...base, held: 2 }, now).free, 10);
  const c = assess({ ...base, free: 1, held: 3 }, now);
  assert.deepEqual([c.level, c.free], ["aging", 0]);
});
test("kapasiteden büyük sayı gösterilmez", () => assert.equal(assess({ ...base, free: 51 }, now).free, null));
test("İSPARK tarihi ve otopark adı", () => {
  assert.equal(parseIsparkDate("10.12.2026 01:00:02"), "2026-12-09T22:00:02.000Z");
  assert.equal(parseIsparkDate(null), null);
  assert.equal(isCarLot("4.Levent Servis ve Turizm Araçları Açık Otoparkı"), false);
  assert.equal(isCarLot("19 Mayıs Açık"), true);
});
test("başlayan saat tam ücretlenir", () => assert.equal(priceKurus(now, new Date(now.getTime() + 61 * 60_000), 5000), 10000));
