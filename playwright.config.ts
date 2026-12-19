import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  // Playwright artifacts go to their own folder, because outputDir is cleared before every run and test-results/ also
  // holds mockup shots (mockups/) and comparison shots (visual/)
  outputDir: "test-results/artifacts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // The CI machine has 4 cores; Playwright takes half by default
  workers: process.env.CI ? 4 : undefined,
  reporter: process.env.CI ? [["list"], ["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
    // Locally the system Chrome (downloading the Playwright browser is sometimes blocked), in CI its own Chromium
    channel: process.env.CI ? undefined : "chrome",
  },
  projects: [
    { name: "web", use: { viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    // In CI a separate step has already built the app
    command: process.env.CI ? "pnpm start" : "pnpm build && pnpm start",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    // Variables (Supabase address, keys, Turnstile) pass from the test process to the app server. GEO_DISABLED: place
    // search (Photon, Nominatim) does not leave the tests, and LINKS_DISABLED does the same for site names from links.
    // ASSISTANT_MOCK: the assistant answers without a model
    env: { ...(process.env as Record<string, string>), GEO_DISABLED: "1", LINKS_DISABLED: "1", ASSISTANT_MOCK: "1" },
  },
});
