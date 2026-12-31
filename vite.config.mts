import { createHash } from "node:crypto";
import path from "node:path";
import { cloudflare } from "@cloudflare/vite-plugin";
import vinext from "vinext";
import { defineConfig } from "vite";
import { PUBLIC_VARS } from "./cloudflare.public-vars.mts";

// Jen pro build: vývoj si bere hodnoty z .env.local.
if (process.argv.includes("build")) {
  for (const [name, value] of Object.entries(PUBLIC_VARS)) process.env[name] ||= value;
}

export default defineConfig({
  plugins: [
    vinext(),
    cloudflare({ viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] } }),
  ],
  resolve: {
    alias: [
      // sharp je nativní modul a ve Workeru neběží, obrázky tam zpracuje Cloudflare Images.
      {
        find: "@/lib/process-artwork",
        replacement: path.join(import.meta.dirname, "lib/process-artwork.cloudflare.ts"),
      },
    ],
  },
  css: {
    modules: {
      generateScopedName(name: string, filename: string) {
        const file = path.relative(import.meta.dirname, filename.replace(/\?.*$/, "")).replaceAll("\\", "/");
        return `_${name}_${createHash("sha256").update(file).digest("hex").slice(0, 7)}`;
      },
    },
  },
});
