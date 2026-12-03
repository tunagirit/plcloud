import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

export default defineConfig({
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // Relative paths, so the build also works from a sub-folder (e.g. GitHub Pages).
  base: "./",
  build: { target: "es2022", chunkSizeWarningLimit: 1000 },
  server: { port: 5173 },
});
