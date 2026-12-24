import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";

import { chromium, expect, test } from "@playwright/test";

const MAC = process.platform === "darwin";
const MAC_APP = path.join(import.meta.dirname, "../release", process.arch === "arm64" ? "mac-arm64" : "mac", "Rhytm.app");
const PROGRAM = MAC ? path.join(MAC_APP, "Contents/MacOS/Rhytm") : path.join(import.meta.dirname, "../release/win-unpacked/Rhytm.exe");

// Needs `pnpm dist` first. The packaged program refuses the Node inspector, so it is driven through Chromium's own port.
// It starts with no network, and an address from the environment that would work if it were (wrongly) accepted
test("the packaged program shows the offline screen and ignores another address", async () => {
  const other = createServer((_request, response) => response.end("<title>Other</title>")).listen(0, "127.0.0.1");
  await once(other, "listening");
  const userData = mkdtempSync(path.join(tmpdir(), "rhytm-packaged-"));
  const port = 9377;
  const program = spawn(
    PROGRAM,
    [`--remote-debugging-port=${port}`, `--user-data-dir=${userData}`, "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", "--use-mock-keychain"],
    { env: { ...process.env, RHYTM_APP_URL: `http://127.0.0.1:${(other.address() as { port: number }).port}` } },
  );
  const ended = once(program, "exit");
  let output = "";
  program.stderr.on("data", (text) => (output += text));
  try {
    await expect(async () => {
      const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
      const page = browser.contexts()[0].pages()[0];
      await expect(page.getByRole("heading", { name: "Nie ma internetu" })).toBeVisible({ timeout: 2000 });
      expect(await page.evaluate(() => document.querySelector("img")!.naturalWidth)).toBeGreaterThan(0);
    }).toPass({ timeout: 20_000 });
  } catch (error) {
    throw new Error(`Exit code ${program.exitCode}, signal ${program.signalCode}, output: ${output.slice(-3000)}`, { cause: error });
  } finally {
    program.kill();
    await ended;
    other.close();
    rmSync(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

// Only in CI: it starts the program with the real profile and registers rhytm:// for the whole Windows account
test("the packaged program registers rhytm://", async () => {
  test.skip(MAC, "macOS reads it from the program itself");
  test.skip(!process.env.CI, "would take over rhytm:// from the installed program");
  const program = spawn(PROGRAM);
  const ended = once(program, "exit");
  try {
    await expect.poll(() => {
      try {
        return execFileSync("reg", ["query", "HKCU\\Software\\Classes\\rhytm\\shell\\open\\command", "/ve"], { encoding: "utf8", stdio: "pipe" });
      } catch {
        return "";
      }
    }, { timeout: 20_000 }).toContain(`"${PROGRAM}" "%1"`);
  } finally {
    program.kill();
    await ended;
  }
});

test("the packaged program is signed, opens rhytm:// and says why it needs the microphone", () => {
  test.skip(!MAC, "only macOS");
  execFileSync("codesign", ["--verify", "--deep", "--strict", MAC_APP]);
  const info = JSON.parse(execFileSync("plutil", ["-convert", "json", "-o", "-", path.join(MAC_APP, "Contents/Info.plist")], { encoding: "utf8" }));
  expect(info.CFBundleURLTypes[0].CFBundleURLSchemes).toEqual(["rhytm"]);
  expect(info.NSMicrophoneUsageDescription).toContain("głosówki");
});
