import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, net, Notification, powerMonitor, session, shell, Tray, type IpcMainEvent, type IpcMainInvokeEvent, type WebContents } from "electron";

import { APP_ORIGIN } from "./config.js";
import { externalUrl, isAppUrl, isSignInUrl, signInReturnPath } from "./navigation.js";
import { mayUse } from "./permissions.js";
import { createSecretClipboard } from "./secret-clipboard.js";

const OFFLINE_PAGE = path.join(import.meta.dirname, "../assets/offline.html");
// The link on the offline screen, which has no scripts. It never loads: `will-navigate` catches it
const RETRY_URL = "https://retry.invalid/";
const ERR_ABORTED = -3;
const SIGN_IN_LIMIT_MS = 10 * 60 * 1000;
const TRAY_ICON = path.join(import.meta.dirname, "../assets/tray.ico");
// Started by Windows: only the icon by the clock, without the window
const HIDDEN = "--hidden";
const LOGIN_ITEM = { args: [HIDDEN] };
// A window hidden for longer may hold an old version of the page
const STALE_MS = 12 * 60 * 60 * 1000;
// A command from the icon waits this long for the page to load
const COMMAND_LIMIT_MS = 30 * 1000;
// A page that crashes again so soon is loaded only when the person opens the window
const CRASH_LOOP_MS = 60 * 1000;
// The same check as in src/components/shell/desktop-commands.tsx
const OPEN_DIALOG = "[...document.querySelectorAll('[role=dialog]:not(form), [role=alertdialog]')].some((dialog) => dialog.checkVisibility())";
// Tests bring their own profile; they must not take over rhytm:// from the installed program
const OWN_PROFILE = app.commandLine.hasSwitch("user-data-dir");

let mainWindow: BrowserWindow | null = null;
// The address that did not load, while the offline screen is shown
let failedUrl: string | null = null;
// Without a reference the icon would disappear
let tray: Tray | null = null;
let quitting = false;
let hiddenAt: number | null = null;
// The page is being refreshed after a long time: with unsaved changes it stays as it is, without a question
let refreshing = false;
let crashedAt = 0;
let readyForCommands = false;
let waitingCommand: { command: Command; at: number } | null = null;
const secret = createSecretClipboard(clipboard);

type Command = "add-block" | "log-run";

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

function showWindow() {
  const window = mainWindow;
  if (!window) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
  if (window.webContents.isCrashed()) reload(window.webContents);
  const stale = hiddenAt !== null && Date.now() - hiddenAt > STALE_MS;
  // Without the network the old page is better than the offline screen, so the next opening tries again
  if (stale && !net.isOnline()) return;
  hiddenAt = null;
  if (stale) void refresh(window.webContents);
}

// A form left open in a dialog counts as unsaved too
async function refresh(contents: WebContents) {
  refreshing = true;
  const busy = await contents.executeJavaScript(OPEN_DIALOG).catch(() => false);
  if (contents.isDestroyed()) return;
  if (busy) keepPage();
  else reload(contents);
}

function keepPage() {
  refreshing = false;
  deliverCommand();
}

function recoverFromCrash(window: BrowserWindow) {
  window.webContents.on("render-process-gone", (_event, { reason }) => {
    if (reason === "clean-exit") return;
    // The page can no longer clear the clipboard itself
    void secret.clear();
    readyForCommands = false;
    refreshing = false;
    const again = Date.now() - crashedAt < CRASH_LOOP_MS;
    crashedAt = Date.now();
    if (!again) setImmediate(() => !window.isDestroyed() && reload(window.webContents));
  });
}

function sendCommand(command: Command) {
  waitingCommand = { command, at: Date.now() };
  showWindow();
  deliverCommand();
}

function deliverCommand() {
  // The new page asks for the command itself
  if (refreshing || !readyForCommands || !waitingCommand) return;
  if (Date.now() - waitingCommand.at < COMMAND_LIMIT_MS) mainWindow?.webContents.send("command", waitingCommand.command);
  waitingCommand = null;
}

const lockVault = () => mainWindow?.webContents.send("command", "lock-vault");

function hideWindow(window: BrowserWindow) {
  window.hide();
  hiddenAt ??= Date.now();
  lockVault();
  const hintShown = path.join(app.getPath("userData"), "tray-hint-shown");
  if (existsSync(hintShown)) return;
  writeFileSync(hintShown, "");
  const hint = new Notification({
    title: "Rhytm działa dalej przy zegarze",
    body: "Kliknij ikonę, żeby wrócić. Może być schowana pod strzałką. Żeby zamknąć program, wybierz z jej menu „Zakończ”.",
  });
  hint.on("click", showWindow);
  hint.show();
}

function createTray() {
  tray = new Tray(TRAY_ICON);
  tray.setToolTip("Rhytm");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Otwórz rhytm", click: showWindow },
      { type: "separator" },
      { label: "Dodaj blok", click: () => sendCommand("add-block") },
      { label: "Zapisz bieg", click: () => sendCommand("log-run") },
      { type: "separator" },
      { label: "Zakończ", click: () => app.quit() },
    ]),
  );
  tray.on("click", showWindow);
}

// Only the page of rhytm itself, never a frame inside it
const fromApp = (event: IpcMainEvent | IpcMainInvokeEvent) =>
  event.senderFrame !== null && event.senderFrame === event.sender.mainFrame && isAppUrl(event.senderFrame.url, APP_ORIGIN);

function answerPage() {
  const handle = (channel: string, answer: (value: unknown) => unknown) =>
    ipcMain.handle(channel, (event, value: unknown) => {
      if (!fromApp(event)) throw new Error("Not allowed");
      return answer(value);
    });
  // Also false when the person turned it off in the Windows settings
  const startsWithSystem = () => app.getLoginItemSettings(LOGIN_ITEM).executableWillLaunchAtLogin;
  handle("get-info", () => ({ version: app.getVersion(), startWithSystem: startsWithSystem() }));
  handle("set-start-with-system", (on) => {
    if (typeof on !== "boolean") throw new Error("Not a boolean");
    app.setLoginItemSettings({ ...LOGIN_ITEM, openAtLogin: on });
    return startsWithSystem();
  });
  handle("secret-copied", () => secret.copied());
  handle("clear-secret", () => secret.clear());
  ipcMain.on("ready-for-commands", (event) => {
    if (!fromApp(event)) return;
    readyForCommands = true;
    deliverCommand();
  });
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
    // A new page has no listeners yet, and it no longer remembers to clear the clipboard
    refreshing = false;
    readyForCommands = false;
    void secret.clear();
  });
}

// Without this Electron silently refuses to close a page with unsaved changes
function askBeforeLosingChanges(window: BrowserWindow) {
  window.webContents.on("will-prevent-unload", (event) => {
    if (refreshing && !quitting) return keepPage();
    // "Zakończ" may come from the icon while the window is hidden
    showWindow();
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
    else quitting = false;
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
    show: false,
    backgroundColor: "#ffffff",
    webPreferences: {
      preload: path.join(import.meta.dirname, "preload.cjs"),
      additionalArguments: [`--rhytm-origin=${APP_ORIGIN}`],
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
  window.on("close", (event) => {
    if (quitting) return;
    event.preventDefault();
    hideWindow(window);
  });

  guardNavigation(window.webContents);
  showOfflineScreen(window.webContents);
  askBeforeLosingChanges(window);
  recoverFromCrash(window);
  window.setMenu(createMenu(window));
  window.setMenuBarVisibility(false);
  load(window.webContents, takeSignInReturn(process.argv) ?? APP_ORIGIN);
  if (process.argv.includes(HIDDEN)) hiddenAt = Date.now();
  else window.show();
}

// A development run must not share the profile and the lock with the installed program
if (!app.isPackaged && !OWN_PROFILE) app.setPath("userData", `${app.getPath("userData")}-dev`);

// The web recognizes the app by this (src/lib/user-agent.ts)
app.userAgentFallback += ` RhytmDesktop/${app.getVersion()}`;

// Windows shows notifications only for a program that it knows from the Start menu, where the installer uses this id
if (app.isPackaged) app.setAppUserModelId("pl.rhytm.desktop");

if (app.requestSingleInstanceLock()) {
  if (app.isPackaged && !OWN_PROFILE) app.setAsDefaultProtocolClient("rhytm");
  app.on("second-instance", (_event, commandLine) => {
    if (!mainWindow || commandLine.includes(HIDDEN)) return;
    const signInReturn = takeSignInReturn(commandLine);
    // The new page is fresh anyway
    if (signInReturn) hiddenAt = null;
    showWindow();
    if (signInReturn) load(mainWindow.webContents, signInReturn);
  });
  app.on("before-quit", () => (quitting = true));
  app.on("window-all-closed", () => app.quit());
  app.on("will-quit", (event) => {
    if (!secret.waiting()) return;
    event.preventDefault();
    void secret.clear().finally(() => app.quit());
  });
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    restrictPermissions();
    answerPage();
    createWindow();
    createTray();
    powerMonitor.on("lock-screen", lockVault);
    powerMonitor.on("suspend", lockVault);
  });
} else {
  app.quit();
}
