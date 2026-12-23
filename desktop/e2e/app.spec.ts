import { once } from "node:events";
import { createServer, type Server } from "node:http";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { _electron, expect, test as base, type ElectronApplication, type Page } from "@playwright/test";

const LINKS = {
  external: "https://example.com/a",
  lookalike: "https://127.0.0.1.example.com/",
  script: "javascript:document.title='hacked'",
  file: "file:///C:/Windows/win.ini",
  protocol: "ms-settings:privacy",
  redirect: "/redirect",
  "sign-in": "https://abc.supabase.co/auth/v1/authorize?provider=google",
};

const HOME = `<!doctype html><title>Home</title><h1>Home</h1>
${Object.entries(LINKS).map(([id, href]) => `<a id="${id}" href="${href}">${id}</a> <a id="${id}-new" target="_blank" href="${href}">${id} new</a>`).join("<br>")}
<a id="own-new" target="_blank" href="/second">own</a>
<a id="download" download="data.csv" href="/file">download</a>
<button id="export">export</button>
<script>window.unsaved = false; addEventListener("beforeunload", (e) => window.unsaved && e.preventDefault());
document.getElementById("export").onclick = () => {
  const url = URL.createObjectURL(new Blob(["a,b"]));
  Object.assign(document.createElement("a"), { href: url, download: "data.csv" }).click();
  URL.revokeObjectURL(url);
};</script>`;

class Site {
  server: Server | null = null;
  port = 0;
  callbacks: string[] = [];
  userAgent = "";

  async start() {
    this.server = createServer((request, response) => {
      this.userAgent = request.headers["user-agent"] ?? "";
      if (request.url?.startsWith("/auth/callback")) {
        this.callbacks.push(request.url);
        return response.writeHead(200, { "content-type": "text/html" }).end("<title>Signed in</title>");
      }
      if (request.url === "/redirect") return response.writeHead(302, { location: LINKS.external }).end();
      if (request.url === "/file") return response.writeHead(200, { "content-disposition": "attachment; filename=data.csv" }).end("a,b");
      response.writeHead(200, { "content-type": "text/html" }).end(request.url === "/second" ? "<title>Second</title>" : HOME);
    });
    await new Promise<void>((resolve) => this.server!.listen(this.port, "127.0.0.1", resolve));
    this.port = (this.server.address() as { port: number }).port;
  }

  async stop() {
    this.server?.closeAllConnections();
    await new Promise((resolve) => (this.server ? this.server.close(resolve) : resolve(null)));
    this.server = null;
  }
}

type Fixtures = { site: Site; app: ElectronApplication; page: Page; userData: string; online: boolean };

const test = base.extend<Fixtures>({
  online: [true, { option: true }],
  site: async ({ online }, provide) => {
    const site = new Site();
    await site.start();
    if (!online) await site.stop();
    await provide(site);
    await site.stop();
  },
  userData: async ({}, provide) => {
    const folder = mkdtempSync(path.join(tmpdir(), "rhytm-desktop-"));
    await provide(folder);
    rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  },
  app: async ({ site, userData }, provide) => {
    const app = await _electron.launch({
      args: [path.join(import.meta.dirname, ".."), `--user-data-dir=${userData}`, "--use-fake-device-for-media-stream"],
      env: { ...process.env, RHYTM_APP_URL: `http://127.0.0.1:${site.port}` } as Record<string, string>,
    });
    // Nothing may really open on this computer; the addresses are collected instead
    await app.evaluate(({ shell }) => {
      const opened: string[] = [];
      Object.assign(globalThis, { opened });
      shell.openExternal = async (url) => void opened.push(url);
    });
    const program = app.process();
    await provide(app);
    // A test may have closed it already. The folder can go only after the process ends
    const ended = program.exitCode === null ? once(program, "exit") : null;
    await app.evaluate(({ app }) => app.exit()).catch(() => {});
    await ended;
  },
  page: async ({ app }, provide) => provide(await app.firstWindow()),
});

const opened = (app: ElectronApplication) => app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened);

const title = (app: ElectronApplication) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.executeJavaScript("document.title") as Promise<string>);

// Playwright waits forever for a navigation that the program has cancelled, so these clicks go around it
async function clickBlocked(app: ElectronApplication, ids: string[]) {
  for (const id of ids) {
    await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.getAllWindows()[0].webContents.executeJavaScript(`document.getElementById("${id}").click()`, true), id);
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
}

test("opens the app without giving the page access to Node", async ({ page }) => {
  await expect(page).toHaveTitle("Home");
  expect(await page.evaluate(() => [typeof (globalThis as { require?: unknown }).require, typeof (globalThis as { process?: unknown }).process])).toEqual(["undefined", "undefined"]);
});

test("sends other sites to the browser and stays in the app", async ({ app, page }) => {
  await expect(page).toHaveTitle("Home");
  await clickBlocked(app, ["external", "external-new", "lookalike"]);
  await expect.poll(() => opened(app)).toEqual([LINKS.external, LINKS.external, LINKS.lookalike]);
  expect(await title(app)).toBe("Home");
  expect(app.windows()).toHaveLength(1);
});

test("does not open scripts, files, other programs or the Google sign-in", async ({ app, page }) => {
  await expect(page).toHaveTitle("Home");
  await clickBlocked(app, ["script-new", "file", "file-new", "protocol", "protocol-new", "sign-in-new"]);
  expect(await opened(app)).toEqual([]);
  expect(await title(app)).toBe("Home");
  expect(app.windows()).toHaveLength(1);
});

// Windows starts the program again with the link
async function startAgain(userData: string, site: Site, ...links: string[]) {
  await _electron
    .launch({ args: [path.join(import.meta.dirname, ".."), `--user-data-dir=${userData}`, ...links], env: { ...process.env, RHYTM_APP_URL: `http://127.0.0.1:${site.port}` } as Record<string, string>, timeout: 5000 })
    .then((second) => second.waitForEvent("close"))
    .catch(() => {});
}

test("signs in with Google in the browser and comes back once", async ({ app, page, userData, site }) => {
  await expect(page).toHaveTitle("Home");
  await page.evaluate(() => Object.assign(window, { stale: true }));
  await clickBlocked(app, ["sign-in"]);
  expect(await opened(app)).toEqual([LINKS["sign-in"]]);
  // Next.js waits for the page to unload after such a redirect, so without a reload the password form would stay dead
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.executeJavaScript("window.stale === undefined && document.title === 'Home'") as Promise<boolean>)).toBe(true);

  await startAgain(userData, site, "rhytm://auth/callback?code=abc-1");
  await expect.poll(() => site.callbacks).toEqual(["/auth/callback?code=abc-1"]);
  await expect.poll(() => title(app)).toBe("Signed in");
  await startAgain(userData, site, "rhytm://auth/callback?code=abc-2");
  expect(site.callbacks).toHaveLength(1);
});

test("ignores a sign-in link nobody asked for", async ({ app, page, userData, site }) => {
  await expect(page).toHaveTitle("Home");
  await startAgain(userData, site, "rhytm://auth/callback?code=abc");
  expect(site.callbacks).toEqual([]);
  expect(await title(app)).toBe("Home");
});

test("tells the server it is the desktop app", async ({ page, site }) => {
  await expect(page).toHaveTitle("Home");
  expect(site.userAgent).toMatch(/ RhytmDesktop\/\d+\.\d+\.\d+$/);
});

test("does not follow a redirect to another site", async ({ app, page }) => {
  await expect(page).toHaveTitle("Home");
  await clickBlocked(app, ["redirect", "redirect-new"]);
  expect(await title(app)).toBe("Home");
  expect(await opened(app)).toEqual([]);
});

test("opens its own pages in the same window", async ({ app, page }) => {
  await page.click("#own-new");
  await expect(page).toHaveTitle("Second");
  expect(app.windows()).toHaveLength(1);
});

test("refuses the camera, the location and notifications", async ({ page }) => {
  const errors = await page.evaluate(async () => [
    await navigator.mediaDevices.getUserMedia({ video: true }).catch((e: Error) => e.name),
    await new Promise((resolve) => navigator.geolocation.getCurrentPosition(() => resolve("allowed"), (e) => resolve(e.code))),
    await Notification.requestPermission(),
  ]);
  expect(errors).toEqual(["NotAllowedError", 1, "denied"]);
});

test("allows the microphone and copying", async ({ page }) => {
  await page.click("h1");
  expect(await page.evaluate(async () => (await navigator.mediaDevices.getUserMedia({ audio: true })).getAudioTracks().length)).toBe(1);
  await page.evaluate(() => navigator.clipboard.write([]).catch((e: Error) => { if (e.name === "NotAllowedError") throw e; }));
});

for (const id of ["download", "export"]) test(`saves a file from #${id} and keeps the page`, async ({ app, page, userData }) => {
  const file = path.join(userData, "saved.csv");
  await app.evaluate(({ session }, savePath) => {
    session.defaultSession.on("will-download", (_event, item) => item.setSavePath(savePath));
  }, file);
  await page.click(`#${id}`);
  await expect.poll(() => { try { return readFileSync(file, "utf8"); } catch { return null; } }).toBe("a,b");
  await expect(page).toHaveTitle("Home");
});

test("asks before closing a page with unsaved changes", async ({ app, page }) => {
  await app.evaluate(({ dialog }) => {
    const answers = [0, 1];
    Object.assign(globalThis, { answers });
    dialog.showMessageBoxSync = () => answers.shift()!;
  });
  // Chromium asks only after the person has touched the page
  await page.click("h1");
  await page.evaluate(() => Object.assign(window, { unsaved: true }));
  const close = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await close();
  await expect.poll(() => app.evaluate(() => (globalThis as unknown as { answers: number[] }).answers.length)).toBe(1);
  await expect(page).toHaveTitle("Home");
  const closed = app.waitForEvent("close");
  await close();
  await closed;
});

test("a second start shows the open window", async ({ app, page, userData, site }) => {
  await expect(page).toHaveTitle("Home");
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].minimize());
  await startAgain(userData, site);
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.isMinimized()))).toEqual([false]);
});

test.describe("without the internet", () => {
  test.use({ online: false });

  test("shows its own screen and returns to the app", async ({ page, site }) => {
    await expect(page.getByRole("heading", { name: "Nie ma internetu" })).toBeVisible();
    await page.getByRole("link", { name: "Spróbuj ponownie" }).click();
    await expect(page.getByRole("heading", { name: "Nie ma internetu" })).toBeVisible();
    await site.start();
    await page.getByRole("link", { name: "Spróbuj ponownie" }).click();
    await expect(page).toHaveTitle("Home");
  });
});

test("goes back to the page that did not load", async ({ app, page, site }) => {
  await expect(page).toHaveTitle("Home");
  await site.stop();
  await page.click("#own-new");
  await expect(page.getByRole("heading", { name: "Nie ma internetu" })).toBeVisible();
  await site.start();
  await page.getByRole("link", { name: "Spróbuj ponownie" }).click();
  await expect(page).toHaveTitle("Second");

  // The offline screen may still be in the history, and it must not be a dead end there
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.navigationHistory.goBack());
  await page.waitForTimeout(500);
  const retry = page.getByRole("link", { name: "Spróbuj ponownie" });
  if (await retry.isVisible()) await retry.click();
  await expect(page).toHaveTitle("Home");
});
