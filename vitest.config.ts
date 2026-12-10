import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig } from "vitest/config";

// Alias "@/" → "src/" (jak w tsconfig.json)
const resolve = { alias: { "@": path.resolve(__dirname, "src") } };
// Testy e2e należą do Playwrighta, nie do Vitesta
const exclude = ["e2e/**", "node_modules/**", ".next/**"];

export default defineConfig({
  plugins: [react()],
  resolve,
  test: {
    projects: [
      // Logika (*.test.ts) bez symulowanej przeglądarki: tworzenie jsdom to największy koszt całego zestawu
      // Hooki (use-*.test.ts) renderują Reacta, więc idą razem z ekranami
      { extends: true, test: { name: "logika", environment: "node", include: ["**/*.test.ts", "**/*.test.mjs"], exclude: [...exclude, "**/use-*.test.ts"] } },
      { extends: true, test: { name: "ekrany", environment: "jsdom", pool: "vmThreads", include: ["**/*.test.tsx", "**/use-*.test.ts"], exclude, setupFiles: ["./vitest.setup.ts"] } },
    ],
  },
});
