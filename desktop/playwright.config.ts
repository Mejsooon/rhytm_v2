import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  // Every test starts its own copy of the program, and windows compete for focus
  workers: 1,
  timeout: 30_000,
  forbidOnly: !!process.env.CI,
  reporter: "list",
});
