// A test cannot open the menu of the icon by the clock or wait a minute, so this keeps the menus that the program
// gives to the icon and the window, and what it does every minute
// Electron loads it with -r, before the program
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { app, BrowserWindow, Menu, Tray } = require("electron");

const setContextMenu = Tray.prototype.setContextMenu;
Tray.prototype.setContextMenu = function (menu) {
  globalThis.trayMenu = menu;
  setContextMenu.call(this, menu);
};

const setMenu = BrowserWindow.prototype.setMenu;
BrowserWindow.prototype.setMenu = function (menu) {
  globalThis.windowMenu = menu;
  setMenu.call(this, menu);
};

// macOS has one menu for the whole program
const setApplicationMenu = Menu.setApplicationMenu;
Menu.setApplicationMenu = (menu) => {
  if (menu) globalThis.windowMenu = menu;
  setApplicationMenu.call(Menu, menu);
};

const startInterval = globalThis.setInterval;
globalThis.setInterval = (callback, delay, ...rest) => {
  if (delay === 60_000) globalThis.everyMinute = callback;
  return startInterval(callback, delay, ...rest);
};

// The same updater as in the program. A test must not run an installer
globalThis.installs = [];
app.once("ready", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("electron-updater").autoUpdater.install = (...options) => globalThis.installs.push(options);
});
