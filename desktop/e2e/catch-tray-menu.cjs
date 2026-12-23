// A test cannot open the menu of the icon by the clock, so it keeps the menu that the program gives to the icon
// Electron loads it with -r, before the program
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { Tray } = require("electron");

const setContextMenu = Tray.prototype.setContextMenu;
Tray.prototype.setContextMenu = function (menu) {
  globalThis.trayMenu = menu;
  setContextMenu.call(this, menu);
};
