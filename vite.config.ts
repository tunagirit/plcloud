import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Relative paths, so the build also works from a sub-folder (e.g. GitHub Pages).
  base: "./",
  build: { target: "es2022", chunkSizeWarningLimit: 1000 },
  server: { port: 5173 },
});
