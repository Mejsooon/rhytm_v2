import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig } from "vitest/config";

// "server-only" is provided by Next itself, in tests it is empty
const resolve = { alias: { "@": path.resolve(__dirname, "src"), "server-only": path.resolve(__dirname, "node_modules/next/dist/compiled/server-only/empty.js") } };
const exclude = ["e2e/**", "node_modules/**", ".next/**", "desktop/node_modules/**", "desktop/dist/**", "desktop/release/**", "mobile/**"];

export default defineConfig({
  plugins: [react()],
  resolve,
  test: {
    projects: [
      // Logic (*.test.ts) without a simulated browser: creating jsdom is the biggest cost of the whole suite. Hooks
      // (use-*.test.ts) render React, so they go together with the screens
      { extends: true, test: { name: "logika", environment: "node", include: ["**/*.test.ts", "**/*.test.mjs"], exclude: [...exclude, "**/use-*.test.ts"] } },
      { extends: true, test: { name: "ekrany", environment: "jsdom", pool: "vmThreads", include: ["**/*.test.tsx", "**/use-*.test.ts"], exclude, setupFiles: ["./vitest.setup.ts"] } },
    ],
  },
});
