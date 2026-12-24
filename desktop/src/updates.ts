import { existsSync } from "node:fs";

import { app } from "electron";
import electronUpdater, { type NsisUpdater } from "electron-updater";

const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

let installer = "";

// Looks for a newer version on GitHub Releases and downloads it in the background
export function watchForUpdates(onReady: () => void) {
  // macOS installs updates only for a signed program, and there is no release for it yet
  if (process.platform !== "win32") return;
  const updater = electronUpdater.autoUpdater;
  // Only for tests; an installed program must not take updates from an address in the environment
  if (!app.isPackaged) {
    if (!process.env.RHYTM_UPDATE_CONFIG) return;
    updater.forceDevUpdateConfig = true;
    updater.updateConfigPath = process.env.RHYTM_UPDATE_CONFIG;
  }
  updater.logger = null;
  updater.disableWebInstaller = true;
  // Its own way starts the installer without `restart`, and `quitAndInstall` before the question about unsaved changes
  updater.autoInstallOnAppQuit = false;
  // No network or no release yet: the next check tries again
  const check = () => void updater.checkForUpdates().catch(() => {});
  const timer = setInterval(check, CHECK_EVERY_MS);
  updater.on("error", () => {});
  updater.on("update-downloaded", ({ downloadedFile }) => {
    installer = downloadedFile;
    clearInterval(timer);
    onReady();
  });
  check();
}

// Only from the `quit` event: the installer replaces the files of the program
export function installUpdate(restart: boolean) {
  if (existsSync(installer)) (electronUpdater.autoUpdater as NsisUpdater).install(true, restart);
  // Removed in the meantime, for example by an antivirus. The program comes back and downloads it again
  else if (restart) app.relaunch();
}
