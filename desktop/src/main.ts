import path from "node:path";

import { app, BrowserWindow, dialog, Menu, session, shell, type WebContents } from "electron";

import { APP_ORIGIN } from "./config.js";
import { externalUrl, isAppUrl, isSignInUrl } from "./navigation.js";
import { mayUse } from "./permissions.js";

const OFFLINE_PAGE = path.join(import.meta.dirname, "../assets/offline.html");
// The link on the offline screen, which has no scripts. It never loads: `will-navigate` catches it
const RETRY_URL = "https://retry.invalid/";
const ERR_ABORTED = -3;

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

// Next.js waits for the page to unload after a redirect to another site, so a cancelled one would leave the password
// form dead: the page has to load again
async function refuseGoogleSignIn(contents: WebContents) {
  if (mainWindow) {
    await dialog.showMessageBox(mainWindow, {
      type: "info",
      title: "Rhytm",
      message: "Logowanie przez Google w aplikacji będzie dostępne wkrótce.",
      detail: "Na razie zaloguj się e-mailem i hasłem.",
      buttons: ["OK"],
    });
  }
  if (!contents.isDestroyed()) reload(contents);
}

function guardNavigation(contents: WebContents) {
  contents.on("will-navigate", (event) => {
    if (isAppUrl(event.url, APP_ORIGIN)) return;
    event.preventDefault();
    if (event.url === RETRY_URL) reload(contents);
    else if (isSignInUrl(event.url)) void refuseGoogleSignIn(contents);
    else openOutside(event.url);
  });
  contents.on("will-redirect", (event) => {
    if (!event.isMainFrame || isAppUrl(event.url, APP_ORIGIN)) return;
    event.preventDefault();
    if (isSignInUrl(event.url)) void refuseGoogleSignIn(contents);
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
  load(window.webContents, APP_ORIGIN);
}

// A development run must not share the profile and the lock with the installed program
if (!app.isPackaged && !app.commandLine.hasSwitch("user-data-dir")) app.setPath("userData", `${app.getPath("userData")}-dev`);

if (app.requestSingleInstanceLock()) {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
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
