// MapLibre'nin worker dosyası ayrı yüklenir; paketle birlikte sunulsun diye public/ altına kopyalanır.
import { cpSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const src = dirname(fileURLToPath(import.meta.resolve("maplibre-gl")));
mkdirSync("public/maplibre", { recursive: true });
for (const f of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) cpSync(join(src, f), join("public/maplibre", f));
