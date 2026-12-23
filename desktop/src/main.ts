import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { app, BrowserWindow, dialog, Menu, session, shell, type WebContents } from "electron";

import { APP_ORIGIN } from "./config.js";
import { externalUrl, isAppUrl, isSignInUrl, signInReturnPath } from "./navigation.js";
import { mayUse } from "./permissions.js";

const OFFLINE_PAGE = path.join(import.meta.dirname, "../assets/offline.html");
// The link on the offline screen, which has no scripts. It never loads: `will-navigate` catches it
const RETRY_URL = "https://retry.invalid/";
const ERR_ABORTED = -3;
const SIGN_IN_LIMIT_MS = 10 * 60 * 1000;
// Tests bring their own profile; they must not take over rhytm:// from the installed program
const OWN_PROFILE = app.commandLine.hasSwitch("user-data-dir");

let mainWindow: BrowserWindow | null = null;
// The address that did not load, while the offline screen is shown
let failedUrl: string | null = null;

function openOutside(url: string) {
  const target = externalUrl(url);
  if (target && !isSignInUrl(target)) void shell.openExternal(target);
}

// A failed load is handled by `did-fail-load`
function load(contents: WebContents, url: string) {
  contents.loadURL(url).catch(() => {});
}

function reload(contents: WebContents) {
  if (failedUrl) load(contents, failedUrl);
  // The offline screen reached through the history
  else if (!isAppUrl(contents.getURL(), APP_ORIGIN)) load(contents, APP_ORIGIN);
  else contents.reload();
}

// Google does not allow sign-in inside app windows, so it goes to the browser, which comes back through rhytm://.
// Next.js waits for the page to unload after a redirect to another site, so without a reload the cancelled one would
// leave the password form dead
function startGoogleSignIn(contents: WebContents, url: string) {
  writeFileSync(signInFile(), String(Date.now()));
  void shell.openExternal(url);
  reload(contents);
}

// When the sign-in began. In a file, because the app may be closed before the browser comes back
const signInFile = () => path.join(app.getPath("userData"), "sign-in-started");

// The page that finishes the sign-in, or null. A link nobody asked for only shows the window: another site could send
// one to move the person off their page
function takeSignInReturn(commandLine: string[]): string | null {
  const returnPath = commandLine.map(signInReturnPath).find((found) => found !== null);
  if (!returnPath) return null;
  let startedAt: number;
  try {
    startedAt = Number(readFileSync(signInFile(), "utf8"));
  } catch {
    return null;
  }
  rmSync(signInFile(), { force: true });
  // Too late: the login page says that it did not work
  return APP_ORIGIN + (Date.now() - startedAt < SIGN_IN_LIMIT_MS ? returnPath : "/logowanie?blad=oauth");
}

function guardNavigation(contents: WebContents) {
  contents.on("will-navigate", (event) => {
    if (isAppUrl(event.url, APP_ORIGIN)) return;
    event.preventDefault();
    if (event.url === RETRY_URL) reload(contents);
    else if (isSignInUrl(event.url)) startGoogleSignIn(contents, event.url);
    else openOutside(event.url);
  });
  contents.on("will-redirect", (event) => {
    if (!event.isMainFrame || isAppUrl(event.url, APP_ORIGIN)) return;
    event.preventDefault();
    if (isSignInUrl(event.url)) startGoogleSignIn(contents, event.url);
  });
  contents.on("will-attach-webview", (event) => event.preventDefault());
  contents.setWindowOpenHandler(({ url }) => {
    if (isAppUrl(url, APP_ORIGIN)) load(contents, url);
    else openOutside(url);
    return { action: "deny" };
  });
}

function showOfflineScreen(contents: WebContents) {
  contents.on("did-fail-load", (_event, code, _description, url, isMainFrame) => {
    if (!isMainFrame || code === ERR_ABORTED || !isAppUrl(url, APP_ORIGIN)) return;
    failedUrl = url;
    void contents.loadFile(OFFLINE_PAGE);
  });
  contents.on("did-navigate", (_event, url) => {
    if (isAppUrl(url, APP_ORIGIN)) failedUrl = null;
  });
}

// Without this Electron silently refuses to close a page with unsaved changes
function askBeforeLosingChanges(window: BrowserWindow) {
  window.webContents.on("will-prevent-unload", (event) => {
    const choice = dialog.showMessageBoxSync(window, {
      type: "question",
      title: "Rhytm",
      message: "Zmiany mogły się jeszcze nie zapisać.",
      detail: "Zostań na chwilę, żeby się zapisały, albo wyjdź bez czekania.",
      buttons: ["Zostań", "Wyjdź"],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (choice === 1) event.preventDefault();
  });
}

function restrictPermissions() {
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback, details) => {
    const media = "mediaTypes" in details ? (details.mediaTypes ?? []) : [];
    callback(mayUse(permission, details.requestingUrl, media, APP_ORIGIN));
  });
  session.defaultSession.setPermissionCheckHandler((_contents, permission, origin, details) =>
    mayUse(permission, origin, details.mediaType ? [details.mediaType] : [], APP_ORIGIN),
  );
  session.defaultSession.setDevicePermissionHandler(() => false);
}

// The menu is never shown on Windows, it only carries the shortcuts. The default one would take Ctrl+Shift+R, which is
// kept for a run
function createMenu(window: BrowserWindow) {
  return Menu.buildFromTemplate([
    {
      label: "Rhytm",
      submenu: [
        { label: "Odśwież", accelerator: "CmdOrCtrl+R", click: () => reload(window.webContents) },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomIn", accelerator: "CmdOrCtrl+=" },
        { role: "zoomOut" },
        { role: "togglefullscreen" },
      ],
    },
  ]);
}

function createWindow() {
  const window = new BrowserWindow({
    name: "main",
    windowStatePersistence: true,
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: "Rhytm",
    backgroundColor: "#ffffff",
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      // No suggestions without a context menu, so only the red lines would be left
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  });
  mainWindow = window;
  window.on("closed", () => (mainWindow = null));

  guardNavigation(window.webContents);
  showOfflineScreen(window.webContents);
  askBeforeLosingChanges(window);
  window.setMenu(createMenu(window));
  window.setMenuBarVisibility(false);
  load(window.webContents, takeSignInReturn(process.argv) ?? APP_ORIGIN);
}

// A development run must not share the profile and the lock with the installed program
if (!app.isPackaged && !OWN_PROFILE) app.setPath("userData", `${app.getPath("userData")}-dev`);

// The web recognizes the app by this (src/lib/user-agent.ts)
app.userAgentFallback += ` RhytmDesktop/${app.getVersion()}`;

if (app.requestSingleInstanceLock()) {
  if (app.isPackaged && !OWN_PROFILE) app.setAsDefaultProtocolClient("rhytm");
  app.on("second-instance", (_event, commandLine) => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
    const signInReturn = takeSignInReturn(commandLine);
    if (signInReturn) load(mainWindow.webContents, signInReturn);
  });
  app.on("window-all-closed", () => app.quit());
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    restrictPermissions();
    createWindow();
  });
} else {
  app.quit();
}
