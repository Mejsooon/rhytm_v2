import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, net, Notification, powerMonitor, session, shell, Tray, type IpcMainEvent, type IpcMainInvokeEvent, type MenuItemConstructorOptions, type WebContents } from "electron";

import { APP_ORIGIN } from "./config.js";
import { externalUrl, isAppUrl, isSignInUrl, signInReturnPath } from "./navigation.js";
import { mayUse } from "./permissions.js";
import { createSecretClipboard } from "./secret-clipboard.js";
import { installUpdate, watchForUpdates } from "./updates.js";

const OFFLINE_PAGE = path.join(import.meta.dirname, "../assets/offline.html");
// The link on the offline screen, which has no scripts. It never loads: `will-navigate` catches it
const RETRY_URL = "https://retry.invalid/";
const ERR_ABORTED = -3;
const SIGN_IN_LIMIT_MS = 10 * 60 * 1000;
const MAC = process.platform === "darwin";
// macOS colours an image whose name ends with "Template" to match the menu bar
const TRAY_ICON = path.join(import.meta.dirname, "../assets", MAC ? "trayTemplate.png" : "tray.ico");
// Started with Windows (macOS says it in the login item settings): only the icon by the clock, without the window
const HIDDEN = "--hidden";
const LOGIN_ITEM = { args: [HIDDEN] };
// A window hidden for longer may hold an old version of the page
const STALE_MS = 12 * 60 * 60 * 1000;
// A command from the icon waits this long for the page to load
const COMMAND_LIMIT_MS = 30 * 1000;
// A page that crashes again so soon is loaded only when the person opens the window
const CRASH_LOOP_MS = 60 * 1000;
// At 100% too little of the page fits on a laptop
const ZOOM = 0.8;
const NOTIFICATION_CHECK_MS = 60 * 1000;
// The same check as in src/components/shell/desktop-commands.tsx
const OPEN_DIALOG = "[...document.querySelectorAll('[role=dialog]:not(form), [role=alertdialog]')].some((dialog) => dialog.checkVisibility())";
// Tests bring their own profile; they must not take over rhytm:// from the installed program
const OWN_PROFILE = app.commandLine.hasSwitch("user-data-dir");

let mainWindow: BrowserWindow | null = null;
// The address that did not load, while the offline screen is shown
let failedUrl: string | null = null;
// Without a reference the icon would disappear
let tray: Tray | null = null;
// The link that started the program on macOS, which does not pass it on the command line
let openedWith: string[] = [];
let quitting = false;
let updateReady = false;
let restartAfterUpdate = false;
let hiddenAt: number | null = null;
let hideAfterFullScreen: (() => void) | null = null;
// The page is being refreshed after a long time: with unsaved changes it stays as it is, without a question
let refreshing = false;
let crashedAt = 0;
let zoom = ZOOM;
let readyForCommands = false;
let waitingCommand: { command: Command; at: number } | null = null;
const secret = createSecretClipboard(clipboard);
// A notification that nothing refers to would no longer react to a click
const notifications: Notification[] = [];

type Command = "add-block" | "log-run";

function openOutside(url: string) {
  const target = externalUrl(url);
  if (target && !isSignInUrl(target)) void shell.openExternal(target);
}

const zoomFile = () => path.join(app.getPath("userData"), "zoom");

function readZoom() {
  try {
    const saved = Number(readFileSync(zoomFile(), "utf8"));
    return saved >= 0.5 && saved <= 2 ? saved : ZOOM;
  } catch {
    return ZOOM;
  }
}

function setZoom(contents: WebContents, factor: number) {
  zoom = Math.min(2, Math.max(0.5, Math.round(factor * 10) / 10));
  contents.zoomFactor = zoom;
  writeFileSync(zoomFile(), String(zoom));
}

// A failed load is handled by `did-fail-load`
function load(contents: WebContents, url: string) {
  contents.loadURL(url).catch(() => {});
}

// A page loaded in a hidden window never finishes: React shows streamed content in an animation frame, and those stop. A
// new window that was not shown yet still gets them, as after a start with the system
function replaceHiddenWindow(window: BrowserWindow) {
  const url = failedUrl ?? window.webContents.getURL();
  failedUrl = null;
  readyForCommands = false;
  refreshing = false;
  // The name of the window must be free before the new one takes it
  window.destroy();
  createWindow(isAppUrl(url, APP_ORIGIN) ? url : APP_ORIGIN, true);
}

// A minimized window stays on the taskbar, and ⌘H hides the whole program for a moment, so these are not replaced
const isHidden = (window: BrowserWindow) => !window.isVisible() && !window.isMinimized() && !(MAC && app.isHidden());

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
  // Opened again before it managed to hide
  if (hideAfterFullScreen) window.removeListener("leave-full-screen", hideAfterFullScreen);
  hideAfterFullScreen = null;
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

// A page that hangs or has crashed never answers
function hasOpenDialog(contents: WebContents): Promise<boolean> {
  if (contents.isCrashed()) return Promise.resolve(false);
  const answer = contents.executeJavaScript(OPEN_DIALOG).catch(() => false) as Promise<boolean>;
  return Promise.race([answer, new Promise<boolean>((resolve) => setTimeout(resolve, 2000, false))]);
}

// A form left open in a dialog counts as unsaved too
async function refresh(contents: WebContents) {
  refreshing = true;
  const busy = await hasOpenDialog(contents);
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
    if (again) return;
    setImmediate(() => {
      if (window.isDestroyed()) return;
      if (isHidden(window)) replaceHiddenWindow(window);
      else reload(window.webContents);
    });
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

function showNotification(title: string, body: string, onClick: () => void) {
  const notification = new Notification({ title, body });
  notification.on("click", onClick);
  notifications.push(notification);
  if (notifications.length > 50) notifications.shift();
  notification.show();
}

async function openFromNotification(url: string) {
  const contents = mainWindow?.webContents;
  if (!contents) return;
  // The entry is also under the bell, so a form that is being filled in and a page that works without the network stay
  const busy = !net.isOnline() || (await hasOpenDialog(contents));
  if (contents.isDestroyed()) return;
  // The new page is fresh anyway
  if (!busy) hiddenAt = null;
  showWindow();
  if (!busy) load(contents, url);
}

// The setting belongs to this computer. On unless the file exists
const notificationsOff = () => path.join(app.getPath("userData"), "notifications-off");
const notificationsOn = () => !existsSync(notificationsOff());

// The timers of a hidden page are not reliable, so the program tells it when to look for new notifications
function checkNotifications() {
  const window = mainWindow;
  if (!window) return;
  // Started with the system before the network was ready: without this there would be no notifications until the window
  // is opened
  if (failedUrl && isHidden(window) && net.isOnline()) replaceHiddenWindow(window);
  else if (notificationsOn()) window.webContents.send("command", "check-notifications");
}

function hideWindow(window: BrowserWindow) {
  // On macOS a hidden full-screen window leaves an empty black screen behind
  if (MAC && window.isFullScreen()) {
    hideAfterFullScreen = () => window.hide();
    window.once("leave-full-screen", hideAfterFullScreen);
    window.setFullScreen(false);
  } else window.hide();
  hiddenAt ??= Date.now();
  lockVault();
  const hintShown = path.join(app.getPath("userData"), "tray-hint-shown");
  if (existsSync(hintShown)) return;
  writeFileSync(hintShown, "");
  showNotification(
    "Rhytm działa dalej przy zegarze",
    MAC
      ? "Wrócisz z Docka albo z menu ikony na górze ekranu. Żeby zamknąć program, wybierz z tego menu „Zakończ”."
      : "Kliknij ikonę, żeby wrócić. Może być schowana pod strzałką. Żeby zamknąć program, wybierz z jej menu „Zakończ”.",
    showWindow,
  );
}

async function restartToUpdate() {
  const window = mainWindow;
  // A form in a dialog does not ask about unsaved changes itself
  const busy = window && (await hasOpenDialog(window.webContents));
  if (busy && !window.isDestroyed() && !mayLeave(window)) return;
  restartAfterUpdate = true;
  app.quit();
}

// People who only switch the computer off never choose "Zakończ", so without the notification they would stay with the
// old version
function announceUpdate() {
  updateReady = true;
  showTrayMenu();
  if (notificationsOn()) showNotification("Nowa wersja rhytm jest gotowa", "Kliknij, żeby uruchomić program ponownie. Możesz też poczekać: zainstaluje się, gdy go zakończysz.", () => void restartToUpdate());
}

function createTray() {
  tray = new Tray(TRAY_ICON);
  tray.setToolTip("Rhytm");
  // On macOS a click opens the menu
  if (!MAC) tray.on("click", showWindow);
  showTrayMenu();
}

function showTrayMenu() {
  tray?.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Otwórz rhytm", click: showWindow },
      { type: "separator" },
      { label: "Dodaj blok", click: () => sendCommand("add-block") },
      { label: "Zapisz bieg", click: () => sendCommand("log-run") },
      { type: "separator" },
      ...(updateReady ? [{ label: "Uruchom ponownie i zaktualizuj", click: () => void restartToUpdate() }] : []),
      { label: "Zakończ", click: () => app.quit() },
    ]),
  );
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
  // Also false when the person turned it off in the system settings
  const startsWithSystem = () => {
    const settings = app.getLoginItemSettings(LOGIN_ITEM);
    return MAC ? settings.openAtLogin : settings.executableWillLaunchAtLogin;
  };
  handle("get-info", () => ({ version: app.getVersion(), startWithSystem: startsWithSystem(), notifications: notificationsOn() }));
  handle("set-start-with-system", (on) => {
    if (typeof on !== "boolean") throw new Error("Not a boolean");
    app.setLoginItemSettings({ ...LOGIN_ITEM, openAtLogin: on });
    return startsWithSystem();
  });
  handle("set-notifications", (on) => {
    if (typeof on !== "boolean") throw new Error("Not a boolean");
    if (on) rmSync(notificationsOff(), { force: true });
    else writeFileSync(notificationsOff(), "");
    // The page remembers what is already there, so that only later entries are shown
    if (on) checkNotifications();
  });
  handle("notify", (value) => {
    const { title, body, url } = Object(value) as Record<string, unknown>;
    if (typeof title !== "string" || typeof body !== "string" || typeof url !== "string") throw new Error("Not a notification");
    if (!notificationsOn()) return;
    const target = URL.parse(url, APP_ORIGIN)?.href ?? APP_ORIGIN;
    showNotification(title, body, () => void openFromNotification(isAppUrl(target, APP_ORIGIN) ? target : APP_ORIGIN));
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
    // Every new page starts with the size from `webPreferences`
    contents.zoomFactor = zoom;
    if (isAppUrl(url, APP_ORIGIN)) failedUrl = null;
    // A new page has no listeners yet, and it no longer remembers to clear the clipboard
    refreshing = false;
    readyForCommands = false;
    void secret.clear();
  });
}

function mayLeave(window: BrowserWindow) {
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
  return choice === 1;
}

// Without this Electron silently refuses to close a page with unsaved changes
function askBeforeLosingChanges(window: BrowserWindow) {
  window.webContents.on("will-prevent-unload", (event) => {
    if (refreshing && !quitting) return keepPage();
    if (mayLeave(window)) event.preventDefault();
    else {
      quitting = false;
      restartAfterUpdate = false;
    }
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

// The default menu would take Ctrl+Shift+R, which is kept for a run
function viewMenu(): MenuItemConstructorOptions {
  const onPage = (action: (contents: WebContents) => void) => () => {
    // On macOS the menu also works while the window is hidden, where a refreshed page would never finish
    if (mainWindow && !isHidden(mainWindow)) action(mainWindow.webContents);
  };
  return {
    label: "Widok",
    submenu: [
      { label: "Odśwież", accelerator: "CmdOrCtrl+R", click: onPage(reload) },
      { label: "Zwykły rozmiar", accelerator: "CmdOrCtrl+0", click: onPage((contents) => setZoom(contents, ZOOM)) },
      { label: "Powiększ", accelerator: "CmdOrCtrl+Plus", click: onPage((contents) => setZoom(contents, zoom + 0.1)) },
      // The same without Shift. Hidden shortcuts work only on macOS, and only there is this menu visible
      { label: "Powiększ", accelerator: "CmdOrCtrl+=", visible: !MAC, click: onPage((contents) => setZoom(contents, zoom + 0.1)) },
      { label: "Pomniejsz", accelerator: "CmdOrCtrl+-", click: onPage((contents) => setZoom(contents, zoom - 0.1)) },
      { role: "togglefullscreen", label: "Pełny ekran" },
    ],
  };
}

// On macOS copying, pasting and ⌘Q work only through this menu
const macMenu = () =>
  Menu.buildFromTemplate([
    {
      label: "Rhytm",
      submenu: [
        { role: "about", label: "O programie Rhytm" },
        { type: "separator" },
        { role: "hide", label: "Ukryj Rhytm" },
        { role: "hideOthers", label: "Ukryj pozostałe" },
        { role: "unhide", label: "Pokaż wszystkie" },
        { type: "separator" },
        { role: "quit", label: "Zakończ Rhytm" },
      ],
    },
    {
      label: "Edycja",
      submenu: [
        { role: "undo", label: "Cofnij" },
        { role: "redo", label: "Przywróć" },
        { type: "separator" },
        { role: "cut", label: "Wytnij" },
        { role: "copy", label: "Kopiuj" },
        { role: "paste", label: "Wklej" },
        { role: "pasteAndMatchStyle", label: "Wklej w stylu otoczenia" },
        { role: "selectAll", label: "Zaznacz wszystko" },
      ],
    },
    viewMenu(),
    {
      label: "Okno",
      submenu: [
        { role: "minimize", label: "Minimalizuj" },
        { role: "close", label: "Zamknij okno" },
      ],
    },
  ]);

function createWindow(url: string, hidden: boolean) {
  zoom = readZoom();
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
      zoomFactor: zoom,
    },
  });
  mainWindow = window;
  window.on("closed", () => {
    if (mainWindow === window) mainWindow = null;
  });
  window.on("close", (event) => {
    if (quitting) return;
    event.preventDefault();
    hideWindow(window);
  });

  guardNavigation(window.webContents);
  showOfflineScreen(window.webContents);
  askBeforeLosingChanges(window);
  recoverFromCrash(window);
  if (!MAC) {
    // Never shown, it only carries the shortcuts
    window.setMenu(Menu.buildFromTemplate([viewMenu()]));
    window.setMenuBarVisibility(false);
  }
  load(window.webContents, url);
  if (hidden) hiddenAt = Date.now();
  else window.show();
}

// A development run must not share the profile and the lock with the installed program
if (!app.isPackaged && !OWN_PROFILE) app.setPath("userData", `${app.getPath("userData")}-dev`);

// The web recognizes the app by this (src/lib/user-agent.ts)
app.userAgentFallback += ` RhytmDesktop/${app.getVersion()}`;

// Windows shows notifications only for a program that it knows from the Start menu, where the installer uses this id
if (app.isPackaged && !MAC) app.setAppUserModelId("pl.rhytm.desktop");

if (app.requestSingleInstanceLock()) {
  if (app.isPackaged && !OWN_PROFILE) app.setAsDefaultProtocolClient("rhytm");
  const openAgain = (commandLine: string[]) => {
    if (!mainWindow || commandLine.includes(HIDDEN)) return;
    const signInReturn = takeSignInReturn(commandLine);
    // The new page is fresh anyway
    if (signInReturn) hiddenAt = null;
    showWindow();
    if (signInReturn) load(mainWindow.webContents, signInReturn);
  };
  app.on("second-instance", (_event, commandLine) => openAgain(commandLine));
  // Only macOS: a rhytm:// link, also before the window exists, and a click on the icon in the Dock
  app.on("open-url", (event, url) => {
    event.preventDefault();
    if (mainWindow) openAgain([url]);
    else openedWith = [url];
  });
  app.on("activate", () => {
    if (!mainWindow?.isVisible()) showWindow();
  });
  app.on("before-quit", () => (quitting = true));
  // Closing only hides the window. Without this the program would end while a hidden window is being replaced
  app.on("window-all-closed", () => {
    if (quitting) app.quit();
  });
  app.on("will-quit", (event) => {
    if (!secret.waiting()) return;
    event.preventDefault();
    void secret.clear().finally(() => app.quit());
  });
  app.on("quit", (_event, exitCode) => {
    if (updateReady && exitCode === 0) installUpdate(restartAfterUpdate);
  });
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(MAC ? macMenu() : null);
    restrictPermissions();
    answerPage();
    const signInReturn = takeSignInReturn([...process.argv, ...openedWith]);
    const startedBySystem = process.argv.includes(HIDDEN) || (MAC && app.getLoginItemSettings().wasOpenedAtLogin);
    createWindow(signInReturn ?? APP_ORIGIN, startedBySystem && !signInReturn);
    createTray();
    powerMonitor.on("lock-screen", lockVault);
    powerMonitor.on("suspend", lockVault);
    setInterval(checkNotifications, NOTIFICATION_CHECK_MS);
    watchForUpdates(announceUpdate);
  });
} else {
  app.quit();
}
