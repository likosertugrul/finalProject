/**
 * Her şeyi tek terminalde açar: npm run basla
 * Panel (3200), sürücü sayfası (3201) ve İSPARK aktarımı. Kapanan parça yeniden başlar;
 * .env.local değişince hepsi yeni ayarla açılır. Durdurmak için Ctrl+C.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { watchFile } from "node:fs";
import { connect } from "node:net";

const PARTS = [
  { name: "panel", script: "dev", port: 3200 },
  { name: "sürücü", script: "dev:driver", port: 3201 },
  // Simülatör sunucuda çalışır (migration 0007); yerelde de açmak aynı sayıları iki kez değiştirir.
  // İBB servisi yurt dışından erişilemediği için İSPARK buradan, Türkiye'deki bilgisayardan yenilenir (migration 0008).
  { name: "ispark", script: "ispark:surekli" },
];
const busy = (port: number) => new Promise<boolean>((r) => {
  const s = connect(port, "localhost", () => { s.destroy(); r(true); }).on("error", () => r(false));
});
for (const p of PARTS)
  if (p.port && (await busy(p.port))) {
    console.log(`${p.port} numaralı kapı dolu: ${p.name} başka bir terminalde açık. O terminalde Ctrl+C yapıp yeniden dene.`);
    process.exit(1);
  }

const running = new Map<string, ChildProcess>();
let stopping = false;
// Her parça kendi süreç grubunda: npm'in açtığı alt süreçler de birlikte kapanır
const stop = (c: ChildProcess) => { try { process.kill(-c.pid!, "SIGTERM"); } catch { /* zaten kapanmış */ } };
function start(p: (typeof PARTS)[number]) {
  const c = spawn("npm", ["run", "-s", p.script], { detached: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, NODE_NO_WARNINGS: "1" } });
  running.set(p.name, c);
  for (const out of [c.stdout, c.stderr])
    out.on("data", (d: Buffer) => d.toString().split("\n").filter((l) => l.trim() && !/Saira Stencil|fallback font|\.\/apps\/driver$/.test(l)).forEach((l) => console.log(`[${p.name}] ${l}`)));
  c.on("exit", () => {
    if (stopping) return;
    console.log(`[${p.name}] kapandı, 3 saniye sonra yeniden açılıyor.`);
    setTimeout(() => !stopping && start(p), 3_000);
  });
}
PARTS.forEach(start);
console.log("\nPanel: http://localhost:3200   Sürücü: http://localhost:3201   Durdurmak için Ctrl+C\n");
watchFile(".env.local", { interval: 2_000 }, () => {
  console.log(".env.local değişti, hepsi yeniden açılıyor.");
  running.forEach(stop);
});
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
  process.on(s, () => {
    stopping = true;
    running.forEach(stop);
    setTimeout(() => process.exit(), 500);
  });
