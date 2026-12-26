import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
<form method="post" action="/sign-in"><button id="sign-in-form">sign in</button></form>
<script>window.unsaved = false; addEventListener("beforeunload", (e) => window.unsaved && e.preventDefault());
document.getElementById("export").onclick = () => {
  const url = URL.createObjectURL(new Blob(["a,b"]));
  Object.assign(document.createElement("a"), { href: url, download: "data.csv" }).click();
  URL.revokeObjectURL(url);
};</script>`;

const INSTALLER = "new version";

class Site {
  server: Server | null = null;
  port = 0;
  callbacks: string[] = [];
  userAgent = "";
  update = "";

  async start() {
    this.server = createServer((request, response) => {
      this.userAgent = request.headers["user-agent"] ?? "";
      if (request.url?.startsWith("/auth/callback")) {
        this.callbacks.push(request.url);
        return response.writeHead(200, { "content-type": "text/html" }).end("<title>Signed in</title>");
      }
      if (request.url === "/logowanie?blad=oauth") return response.writeHead(200, { "content-type": "text/html" }).end("<title>Not signed in</title>");
      if (request.url === "/sign-in") return response.writeHead(303, { location: LINKS["sign-in"] }).end();
      if (request.url === "/redirect") return response.writeHead(302, { location: LINKS.external }).end();
      if (request.url?.startsWith("/latest.yml")) return response.end(this.update);
      if (request.url === "/Setup.exe") return response.end(INSTALLER);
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

const launch = (userData: string, site: Site, ...args: string[]) =>
  _electron.launch({
    args: ["-r", path.join(import.meta.dirname, "catch-tray-menu.cjs"), path.join(import.meta.dirname, ".."), `--user-data-dir=${userData}`, ...args],
    env: { ...process.env, RHYTM_APP_URL: `http://127.0.0.1:${site.port}` } as Record<string, string>,
    timeout: 20_000,
  });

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
    const app = await launch(userData, site, "--use-fake-device-for-media-stream");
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

const closeWindow = (app: ElectronApplication) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
const visible = (app: ElectronApplication) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible());

type Bridge = {
  getInfo(): Promise<{ version: string; startWithSystem: boolean; notifications: boolean }>;
  setNotifications(on: unknown): Promise<void>;
  notify(notification: unknown): Promise<void>;
  setStartWithSystem(on: unknown): Promise<boolean>;
  secretCopied(): Promise<void>;
  clearSecret(): Promise<boolean>;
  onCommand(listener: (command: string) => void): () => void;
};
type AppWindow = Window & { rhytmDesktop: Bridge; commands: string[] };

const listen = (page: Page) =>
  page.evaluate(() => {
    const win = window as unknown as AppWindow;
    win.commands = [];
    win.rhytmDesktop.onCommand((command) => win.commands.push(command));
  });
const commands = (page: Page) => page.evaluate(() => (window as unknown as AppWindow).commands);

const chooseInTray = (app: ElectronApplication, label: string) =>
  app.evaluate((_electron, label) => (globalThis as unknown as { trayMenu: Electron.Menu }).trayMenu.items.find((item) => item.label === label)!.click(), label);

const minutePasses = (app: ElectronApplication) => app.evaluate(() => (globalThis as unknown as { everyMinute(): void }).everyMinute());

async function exit(app: ElectronApplication) {
  const ended = once(app.process(), "exit");
  await app.evaluate(({ app }) => app.exit()).catch(() => {});
  await ended;
}

const title = (app: ElectronApplication) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.executeJavaScript("document.title").catch(() => "") as Promise<string>);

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
  await launch(userData, site, ...links)
    .then((second) => second.waitForEvent("close"))
    .catch(() => {});
}

// The form is what the button sends before the page has loaded its scripts
for (const id of ["sign-in", "sign-in-form"]) test(`signs in with Google in the browser from #${id} and comes back once`, async ({ app, page, userData, site }) => {
  await expect(page).toHaveTitle("Home");
  await page.evaluate(() => Object.assign(window, { stale: true }));
  await clickBlocked(app, [id]);
  await expect.poll(() => opened(app)).toEqual([LINKS["sign-in"]]);
  // Next.js waits for the page to unload after such a redirect, so without a reload the password form would stay dead
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.executeJavaScript("window.stale === undefined && document.title === 'Home'") as Promise<boolean>)).toBe(true);

  await startAgain(userData, site, "rhytm://auth/callback?code=abc-1");
  await expect.poll(() => site.callbacks).toEqual(["/auth/callback?code=abc-1"]);
  await expect.poll(() => title(app)).toBe("Signed in");
  await startAgain(userData, site, "rhytm://auth/callback?code=abc-2");
  expect(site.callbacks).toHaveLength(1);
});

test("finishes the sign-in after the app was closed", async ({ app, page, userData, site }) => {
  await expect(page).toHaveTitle("Home");
  await clickBlocked(app, ["sign-in"]);
  await expect.poll(() => opened(app)).toHaveLength(1);
  const program = app.process();
  const ended = once(program, "exit");
  await app.evaluate(({ app }) => app.quit()).catch(() => {});
  await ended;

  const again = await launch(userData, site, "rhytm://auth/callback?code=abc");
  await expect(await again.firstWindow()).toHaveTitle("Signed in");
  expect(site.callbacks).toEqual(["/auth/callback?code=abc"]);
  const endedAgain = once(again.process(), "exit");
  await again.evaluate(({ app }) => app.exit()).catch(() => {});
  await endedAgain;
});

test("finishes the sign-in and opens the window the way macOS asks for it", async ({ app, page, site }) => {
  await expect(page).toHaveTitle("Home");
  await clickBlocked(app, ["sign-in"]);
  await expect.poll(() => opened(app)).toHaveLength(1);
  await closeWindow(app);
  await app.evaluate(({ app }) => app.emit("open-url", { preventDefault() {} }, "rhytm://auth/callback?code=abc"));
  await expect.poll(() => title(app)).toBe("Signed in");
  expect(await visible(app)).toBe(true);
  expect(site.callbacks).toEqual(["/auth/callback?code=abc"]);

  await closeWindow(app);
  await app.evaluate(({ app }) => app.emit("activate", {}, true));
  expect(await visible(app)).toBe(true);
});

test("leaves full screen before it hides on macOS, unless it was opened again", async ({ app, page }) => {
  test.skip(process.platform !== "darwin", "Windows hides it at once");
  await expect(page).toHaveTitle("Home");
  const fullScreen = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen());
  const enter = async () => {
    await app.evaluate(({ BrowserWindow }) => new Promise<void>((resolve) => {
      const window = BrowserWindow.getAllWindows()[0];
      window.once("enter-full-screen", () => resolve());
      window.setFullScreen(true);
    }));
  };
  await enter();
  await closeWindow(app);
  await expect.poll(() => visible(app)).toBe(false);
  expect(await fullScreen()).toBe(false);

  await chooseInTray(app, "Otwórz rhytm");
  await enter();
  await closeWindow(app);
  await chooseInTray(app, "Otwórz rhytm");
  await expect.poll(fullScreen).toBe(false);
  await page.waitForTimeout(500);
  expect(await visible(app)).toBe(true);
});

test("copies and pastes on macOS through the menu", async ({ app }) => {
  test.skip(process.platform !== "darwin", "Windows needs no menu for that");
  const roles = await app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.flatMap((item) => item.submenu!.items.map(({ role }) => role?.toLowerCase())));
  expect(roles).toEqual(expect.arrayContaining(["undo", "cut", "copy", "paste", "selectall", "close", "quit"]));
});

test("says that a late sign-in did not work", async ({ app, page, userData, site }) => {
  await expect(page).toHaveTitle("Home");
  writeFileSync(path.join(userData, "sign-in-started"), String(Date.now() - 11 * 60 * 1000));
  await startAgain(userData, site, "rhytm://auth/callback?code=abc");
  await expect.poll(() => title(app)).toBe("Not signed in");
  expect(site.callbacks).toEqual([]);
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
  const close = () => app.evaluate(({ app }) => app.quit());
  await close();
  await expect.poll(() => app.evaluate(() => (globalThis as unknown as { answers: number[] }).answers.length)).toBe(1);
  await expect(page).toHaveTitle("Home");
  // Staying also takes back "Zakończ": closing the window hides it again
  await closeWindow(app);
  expect(await visible(app)).toBe(false);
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

test("closing the window hides it, says so once and locks the vault", async ({ app, page }) => {
  await expect(page).toHaveTitle("Home");
  await app.evaluate(({ Notification }) => {
    const shown: string[] = [];
    Object.assign(globalThis, { shown });
    Notification.prototype.show = function () { shown.push(this.title); };
  });
  await listen(page);
  await closeWindow(app);
  expect(await visible(app)).toBe(false);
  await expect.poll(() => commands(page)).toEqual(["lock-vault"]);

  await app.evaluate(({ app }) => app.emit("second-instance", {}, [], "", null));
  expect(await visible(app)).toBe(true);
  await closeWindow(app);
  expect(await app.evaluate(() => (globalThis as unknown as { shown: string[] }).shown)).toEqual(["Rhytm działa dalej przy zegarze"]);
});

for (const event of ["lock-screen", "suspend"] as const) test(`locks the vault on ${event}`, async ({ app, page }) => {
  await listen(page);
  await app.evaluate(({ powerMonitor }, event) => void powerMonitor.emit(event), event);
  await expect.poll(() => commands(page)).toEqual(["lock-vault"]);
});

test("the icon opens the window and hands over its command, also to a page that is still loading", async ({ app, page }) => {
  await expect(page).toHaveTitle("Home");
  await listen(page);
  await closeWindow(app);
  await chooseInTray(app, "Dodaj blok");
  expect(await visible(app)).toBe(true);
  await expect.poll(() => commands(page)).toEqual(["lock-vault", "add-block"]);

  await page.reload();
  await chooseInTray(app, "Zapisz bieg");
  await listen(page);
  await expect.poll(() => commands(page)).toEqual(["log-run"]);
});

test("starts hidden with the system and opens from the icon", async ({ site }) => {
  const own = mkdtempSync(path.join(tmpdir(), "rhytm-desktop-"));
  const app = await launch(own, site, "--hidden");
  const page = await app.firstWindow();
  await expect(page).toHaveTitle("Home");
  expect(await visible(app)).toBe(false);
  // A second start by Windows must not open the window, a start by the person must
  await startAgain(own, site, "--hidden");
  expect(await visible(app)).toBe(false);
  await startAgain(own, site);
  await expect.poll(() => visible(app)).toBe(true);
  const ended = once(app.process(), "exit");
  await app.evaluate(({ app }) => app.exit()).catch(() => {});
  await ended;
  rmSync(own, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

test("refreshes the page after 12 hours, but not over unsaved changes or an open dialog", async ({ app, page }) => {
  await expect(page).toHaveTitle("Home");
  await page.click("h1");
  await app.evaluate(({ dialog }) => {
    const real = Date.now;
    const clock = { ahead: 0, asked: 0 };
    Object.assign(globalThis, { clock });
    Date.now = () => real() + clock.ahead;
    dialog.showMessageBoxSync = () => { clock.asked += 1; return 1; };
  });
  const returnAfter = async (hours: number) => {
    await closeWindow(app);
    await app.evaluate(({ app }, hours) => {
      (globalThis as unknown as { clock: { ahead: number } }).clock.ahead += hours * 60 * 60 * 1000;
      app.emit("second-instance", {}, [], "", null);
    }, hours);
    await page.waitForTimeout(500);
  };
  const same = () => page.evaluate(() => "mark" in window);

  await page.evaluate(() => Object.assign(window, { mark: 1, unsaved: true }));
  await returnAfter(13);
  expect(await same()).toBe(true);
  await page.evaluate(() => { Object.assign(window, { unsaved: false }); document.querySelector("h1")!.setAttribute("role", "dialog"); });
  await returnAfter(13);
  expect(await same()).toBe(true);
  await page.evaluate(() => document.querySelector("h1")!.removeAttribute("role"));
  await returnAfter(11);
  expect(await same()).toBe(true);
  await returnAfter(13);
  expect(await same()).toBe(false);
  expect(await app.evaluate(() => (globalThis as unknown as { clock: { asked: number } }).clock.asked)).toBe(0);
});

test("hands over a command to the refreshed page, waits for the network and recovers from a crash", async ({ app, page }) => {
  await expect(page).toHaveTitle("Home");
  await app.evaluate(({ net }) => {
    const real = Date.now;
    const clock = { ahead: 0 };
    Object.assign(globalThis, { clock });
    Date.now = () => real() + clock.ahead;
    net.isOnline = () => false;
  });
  const sleep = () => app.evaluate(() => void ((globalThis as unknown as { clock: { ahead: number } }).clock.ahead += 13 * 60 * 60 * 1000));
  const same = () => page.evaluate(() => "mark" in window);
  await page.evaluate(() => Object.assign(window, { mark: 1 }));
  await listen(page);

  await closeWindow(app);
  await sleep();
  await chooseInTray(app, "Dodaj blok");
  await expect.poll(() => commands(page)).toEqual(["lock-vault", "add-block"]);
  expect(await same()).toBe(true);

  await closeWindow(app);
  await app.evaluate(({ net }) => void (net.isOnline = () => true));
  await chooseInTray(app, "Zapisz bieg");
  // Asked in the middle of the refresh, the page gives an error instead of an answer
  await expect.poll(() => same().catch(() => true)).toBe(false);
  await listen(page);
  await expect.poll(() => commands(page)).toEqual(["log-run"]);

  const crashed = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.isCrashed());
  const crash = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer());
  await crash();
  await expect.poll(crashed).toBe(false);
  await expect.poll(() => title(app)).toBe("Home");
  await crash();
  await expect.poll(crashed).toBe(true);
  await chooseInTray(app, "Otwórz rhytm");
  await expect.poll(crashed).toBe(false);
  await expect.poll(() => title(app)).toBe("Home");
});

test("shows a notification that opens its page, only inside rhytm", async ({ app, page }) => {
  await expect(page).toHaveTitle("Home");
  await app.evaluate(({ Notification }) => {
    const shown: Electron.Notification[] = [];
    Object.assign(globalThis, { shown });
    Notification.prototype.show = function () {
      shown.push(this);
    };
  });
  const shown = () => app.evaluate(() => (globalThis as unknown as { shown: Electron.Notification[] }).shown.map(({ title, body }) => ({ title, body })));
  const click = (index: number) => app.evaluate((_electron, index) => void (globalThis as unknown as { shown: Electron.Notification[] }).shown[index].emit("click"), index);
  const notify = (url: unknown) => page.evaluate((url) => (window as unknown as AppWindow).rhytmDesktop.notify({ title: "Run", body: "in 5 min", url }).catch(() => "refused"), url);

  await notify("/second");
  await notify("https://example.com/");
  expect(await notify(1)).toBe("refused");
  expect(await shown()).toEqual([{ title: "Run", body: "in 5 min" }, { title: "Run", body: "in 5 min" }]);

  await closeWindow(app);
  await click(0);
  await expect(page).toHaveTitle("Second");
  expect(await visible(app)).toBe(true);
  await click(1);
  await expect(page).toHaveTitle("Home");

  // A form that is being filled in stays, and so does the page without the network
  await page.evaluate(() => document.body.insertAdjacentHTML("beforeend", "<div role=dialog>form</div>"));
  await closeWindow(app);
  await click(0);
  await expect.poll(() => visible(app)).toBe(true);
  await page.evaluate(() => document.querySelector("[role=dialog]")!.remove());
  await app.evaluate(({ net }) => void (net.isOnline = () => false));
  await closeWindow(app);
  await click(0);
  await expect.poll(() => visible(app)).toBe(true);
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 200)));
  await expect(page).toHaveTitle("Home");
  expect(await opened(app)).toEqual([]);
});

test("asks for new notifications every minute until they are turned off", async ({ app, page, site, userData }) => {
  await expect(page).toHaveTitle("Home");
  await listen(page);
  await minutePasses(app);
  await expect.poll(() => commands(page)).toEqual(["check-notifications"]);

  const set = (on: unknown) => page.evaluate((on) => (window as unknown as AppWindow).rhytmDesktop.setNotifications(on).catch(() => "refused"), on);
  expect(await set("no")).toBe("refused");
  await set(false);
  await minutePasses(app);
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)));
  expect(await commands(page)).toEqual(["check-notifications"]);

  await exit(app);
  const again = await launch(userData, site);
  const nextPage = await again.firstWindow();
  await expect(nextPage).toHaveTitle("Home");
  const isOn = () => nextPage.evaluate(async () => (await (window as unknown as AppWindow).rhytmDesktop.getInfo()).notifications);
  expect(await isOn()).toBe(false);
  await listen(nextPage);
  await nextPage.evaluate(() => (window as unknown as AppWindow).rhytmDesktop.setNotifications(true));
  await expect.poll(() => commands(nextPage)).toEqual(["check-notifications"]);
  expect(await isOn()).toBe(true);
  await exit(again);
});

test("shows the page at 80% and remembers another size", async ({ app, page, site, userData }) => {
  await expect(page).toHaveTitle("Home");
  const zoom = (of: ElectronApplication) => of.evaluate(({ BrowserWindow }) => Math.round(BrowserWindow.getAllWindows()[0].webContents.zoomFactor * 100));
  expect(await zoom(app)).toBe(80);
  // On Windows the menu belongs to the window and is never shown
  await app.evaluate(() => {
    const items = (globalThis as unknown as { windowMenu: Electron.Menu }).windowMenu.items.flatMap((item) => item.submenu!.items);
    const enlarge = items.find((item) => item.label === "Powiększ")!;
    enlarge.click();
    enlarge.click();
  });
  expect(await zoom(app)).toBe(100);
  await page.reload();
  await expect(page).toHaveTitle("Home");
  expect(await zoom(app)).toBe(100);
  await exit(app);

  const again = await launch(userData, site);
  await expect(await again.firstWindow()).toHaveTitle("Home");
  expect(await zoom(again)).toBe(100);
  await exit(again);
});

test.describe("started with the system before the network", () => {
  test.use({ online: false });
  test("loads the page while still hidden", async ({ app, page, site }) => {
    await expect(page).toHaveTitle("Rhytm");
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].hide());
    await site.start();
    await minutePasses(app);
    await expect.poll(() => title(app)).toBe("Home");
    expect(await visible(app)).toBe(false);
  });
});

test("replaces a hidden window that crashed, without ending the program", async ({ app, page }) => {
  await expect(page).toHaveTitle("Home");
  await closeWindow(app);
  const id = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((window) => window.id).join());
  const before = await id();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer());
  await expect.poll(id).not.toBe(before);
  await expect.poll(() => title(app)).toBe("Home");
  expect(await visible(app)).toBe(false);
  await chooseInTray(app, "Otwórz rhytm");
  expect(await visible(app)).toBe(true);
});

test.describe("with a newer version", () => {
  test.skip(process.platform !== "win32", "macOS has no releases yet");
  const updated = test.extend<{ version: string }>({
    version: ["99.0.0", { option: true }],
    app: async ({ site, userData, version }, provide) => {
      const sha512 = createHash("sha512").update(INSTALLER).digest("base64");
      site.update = `version: ${version}\nfiles:\n  - url: Setup.exe\n    sha512: ${sha512}\n    size: ${INSTALLER.length}\npath: Setup.exe\nsha512: ${sha512}\nreleaseDate: '2027-01-01T00:00:00.000Z'\n`;
      const config = path.join(userData, "update.yml");
      writeFileSync(config, `provider: generic\nurl: http://127.0.0.1:${site.port}\nupdaterCacheDirName: updates\n`);
      const before = { LOCALAPPDATA: process.env.LOCALAPPDATA, RHYTM_UPDATE_CONFIG: process.env.RHYTM_UPDATE_CONFIG };
      Object.assign(process.env, { LOCALAPPDATA: userData, RHYTM_UPDATE_CONFIG: config });
      const app = await launch(userData, site).finally(() => {
        process.env.LOCALAPPDATA = before.LOCALAPPDATA;
        delete process.env.RHYTM_UPDATE_CONFIG;
      });
      const ended = once(app.process(), "exit");
      await provide(app);
      await app.evaluate(({ app }) => app.exit()).catch(() => {});
      await ended;
    },
  });
  const LABEL = "Uruchom ponownie i zaktualizuj";
  const offered = (app: ElectronApplication) => app.evaluate((_electron, label) => (globalThis as unknown as { trayMenu: Electron.Menu }).trayMenu.items.some((item) => item.label === label), LABEL);
  // The program ends right after the installer starts, so what it was started with is written to a file
  const recordInstalls = (app: ElectronApplication, file: string) =>
    app.evaluate(({ app }, file) => {
      app.on("quit", () => process.getBuiltinModule("node:fs").writeFileSync(file, JSON.stringify((globalThis as unknown as { installs: unknown[] }).installs)));
    }, file);

  for (const [name, label, options] of [["restarts", LABEL, [[true, true]]], ["installs it at the end", "Zakończ", [[true, false]]]] as const)
    updated(`${name} from the icon`, async ({ app, page, userData }) => {
      await expect(page).toHaveTitle("Home");
      await expect.poll(() => offered(app), { timeout: 10_000 }).toBe(true);
      const file = path.join(userData, "installs.json");
      await recordInstalls(app, file);
      const ended = once(app.process(), "exit");
      await chooseInTray(app, label).catch(() => {});
      await ended;
      expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(options);
    });

  updated("comes back when the downloaded installer is gone", async ({ app, page, userData }) => {
    await expect(page).toHaveTitle("Home");
    await expect.poll(() => offered(app), { timeout: 10_000 }).toBe(true);
    rmSync(path.join(userData, "updates"), { recursive: true });
    const file = path.join(userData, "relaunched");
    await app.evaluate(({ app }, file) => void (app.relaunch = () => process.getBuiltinModule("node:fs").writeFileSync(file, "yes")), file);
    const ended = once(app.process(), "exit");
    await chooseInTray(app, LABEL).catch(() => {});
    await ended;
    expect(readFileSync(file, "utf8")).toBe("yes");
  });

  updated("does not restart over a form or unsaved changes", async ({ app, page, userData }) => {
    await expect(page).toHaveTitle("Home");
    await expect.poll(() => offered(app), { timeout: 10_000 }).toBe(true);
    await app.evaluate(({ dialog }) => {
      const asked: number[] = [];
      Object.assign(globalThis, { asked });
      dialog.showMessageBoxSync = () => asked.push(0) && 0;
    });
    const asked = () => app.evaluate(() => (globalThis as unknown as { asked: number[] }).asked.length);
    await page.evaluate(() => document.body.insertAdjacentHTML("beforeend", "<div role=dialog>form</div>"));
    await chooseInTray(app, LABEL);
    await expect.poll(asked).toBe(1);
    await page.evaluate(() => {
      document.querySelector("[role=dialog]")!.remove();
      Object.assign(window, { unsaved: true });
    });
    await page.locator("h1").click();
    await chooseInTray(app, LABEL);
    await expect.poll(asked).toBe(2);
    expect(await visible(app)).toBe(true);

    // The stopped restart must not come back with an ordinary end of the program
    await page.evaluate(() => Object.assign(window, { unsaved: false }));
    const file = path.join(userData, "installs.json");
    await recordInstalls(app, file);
    const ended = once(app.process(), "exit");
    await chooseInTray(app, "Zakończ").catch(() => {});
    await ended;
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual([[true, false]]);
  });

  updated.describe("that is really older", () => {
    updated.use({ version: "0.0.1" });
    updated("stays with the present one", async ({ app, page }) => {
      await expect(page).toHaveTitle("Home");
      await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 1000)));
      expect(await offered(app)).toBe(false);
    });
  });
});

test("turns the start with the system on and off", async ({ app, page }) => {
  await expect(page).toHaveTitle("Home");
  // A test must not change what starts on this computer
  await app.evaluate(({ app }) => {
    let on = false;
    app.getLoginItemSettings = (options) => ({ openAtLogin: on, executableWillLaunchAtLogin: on && options?.args?.[0] === "--hidden" }) as Electron.LoginItemSettings;
    app.setLoginItemSettings = (settings) => void (on = settings.openAtLogin === true && settings.args?.[0] === "--hidden");
  });
  const answers = await page.evaluate(async () => {
    const { rhytmDesktop } = window as unknown as AppWindow;
    return [
      (await rhytmDesktop.getInfo()).startWithSystem,
      await rhytmDesktop.setStartWithSystem(true),
      (await rhytmDesktop.getInfo()).startWithSystem,
      await rhytmDesktop.setStartWithSystem("no").catch(() => "refused"),
      await rhytmDesktop.setStartWithSystem(false),
    ];
  });
  expect(answers).toEqual([false, true, true, "refused", false]);
});

test("clears a copied secret, also when the page goes away, and leaves other text", async ({ app, page }) => {
  await expect(page).toHaveTitle("Home");
  // Not the real clipboard, which belongs to the person at this computer
  await app.evaluate(({ clipboard }) => {
    const board = { text: "secret" };
    Object.assign(globalThis, { board });
    clipboard.readText = async () => board.text;
    clipboard.clear = () => void (board.text = "");
  });
  const text = (value?: string) =>
    app.evaluate((_electron, value) => {
      const { board } = globalThis as unknown as { board: { text: string } };
      if (value !== undefined) board.text = value;
      return board.text;
    }, value);
  const run = (action: "secretCopied" | "clearSecret") => page.evaluate((action) => (window as unknown as AppWindow).rhytmDesktop[action](), action);

  await run("secretCopied");
  expect(await run("clearSecret")).toBe(true);
  expect(await text()).toBe("");

  await text("secret");
  await run("secretCopied");
  await text("my note");
  expect(await run("clearSecret")).toBe(false);
  expect(await text()).toBe("my note");

  await run("secretCopied");
  await page.reload();
  await expect.poll(() => text()).toBe("");
});

test("gives the bridge only to the main page of rhytm", async ({ app, page, site }) => {
  await expect(page).toHaveTitle("Home");
  await page.evaluate(() => void document.body.append(Object.assign(document.createElement("iframe"), { src: "/second" })));
  const frame = await page.waitForSelector("iframe").then((element) => element.contentFrame());
  await frame!.waitForLoadState();
  expect(await frame!.evaluate(() => "rhytmDesktop" in window)).toBe(false);
  expect(await page.evaluate(() => "rhytmDesktop" in window)).toBe(true);
  await site.stop();
  await page.click("#own-new");
  await expect(page.getByRole("heading", { name: "Nie ma internetu" })).toBeVisible();
  expect(await page.evaluate(() => "rhytmDesktop" in window)).toBe(false);
  expect(app.windows()).toHaveLength(1);
});
