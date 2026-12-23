import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";

import { chromium, expect, test } from "@playwright/test";

// Needs `pnpm dist` first. The packaged program refuses the Node inspector, so it is driven through Chromium's own port.
// It starts with no network, and an address from the environment that would work if it were (wrongly) accepted
test("the packaged program shows the offline screen and ignores another address", async () => {
  const other = createServer((_request, response) => response.end("<title>Other</title>")).listen(0, "127.0.0.1");
  await once(other, "listening");
  const userData = mkdtempSync(path.join(tmpdir(), "rhytm-packaged-"));
  const port = 9377;
  const program = spawn(
    path.join(import.meta.dirname, "../release/win-unpacked/Rhytm.exe"),
    [`--remote-debugging-port=${port}`, `--user-data-dir=${userData}`, "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
    { env: { ...process.env, RHYTM_APP_URL: `http://127.0.0.1:${(other.address() as { port: number }).port}` } },
  );
  const ended = once(program, "exit");
  try {
    await expect(async () => {
      const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
      const page = browser.contexts()[0].pages()[0];
      await expect(page.getByRole("heading", { name: "Nie ma internetu" })).toBeVisible({ timeout: 2000 });
      expect(await page.evaluate(() => document.querySelector("img")!.naturalWidth)).toBeGreaterThan(0);
    }).toPass({ timeout: 20_000 });
  } finally {
    program.kill();
    await ended;
    other.close();
    rmSync(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

// Only in CI: it starts the program with the real profile and registers rhytm:// for the whole Windows account
test("the packaged program registers rhytm://", async () => {
  test.skip(!process.env.CI, "would take over rhytm:// from the installed program");
  const exe = path.join(import.meta.dirname, "../release/win-unpacked/Rhytm.exe");
  const program = spawn(exe);
  const ended = once(program, "exit");
  try {
    await expect.poll(() => {
      try {
        return execFileSync("reg", ["query", "HKCU\\Software\\Classes\\rhytm\\shell\\open\\command", "/ve"], { encoding: "utf8", stdio: "pipe" });
      } catch {
        return "";
      }
    }, { timeout: 20_000 }).toContain(`"${exe}" "%1"`);
  } finally {
    program.kill();
    await ended;
  }
});
