import { existsSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";

// Bütün anahtarlar depo kökündeki tek .env.local dosyasında durur.
const env = join(process.cwd(), "../../.env.local");
if (existsSync(env)) process.loadEnvFile(env);

const nextConfig: NextConfig = {
  output: "export", // Capacitor statik dosya paketler; sunucu özelliği kullanılamaz
  trailingSlash: true,
  images: { unoptimized: true },
  transpilePackages: ["@parknet/core"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
