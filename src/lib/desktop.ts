// What the desktop app lets the page do (desktop/src/preload.cts). The installed program may be older than the page, so
// a function added later has to be checked before use.
export type DesktopCommand = "add-block" | "log-run" | "lock-vault" | "check-notifications";

export type DesktopBridge = {
  platform: string;
  getInfo(): Promise<{ version: string; startWithSystem: boolean; notifications?: boolean }>;
  // The state after the change; the system may refuse it
  setStartWithSystem(on: boolean): Promise<boolean>;
  // Since 0.4.0, like the "check-notifications" command and `notifications` above
  setNotifications?(on: boolean): Promise<void>;
  // Shows nothing while they are off. A click opens the address, only inside the app
  notify?(notification: { title: string; body: string; url: string }): Promise<void>;
  // Remembers what is in the clipboard now, so that clearSecret clears only that
  secretCopied(): Promise<void>;
  // false = something else was copied in the meantime
  clearSecret(): Promise<boolean>;
  onCommand(listener: (command: DesktopCommand) => void): () => void;
};

// null in a browser
export function desktopBridge(): DesktopBridge | null {
  return (globalThis as { rhytmDesktop?: DesktopBridge }).rhytmDesktop ?? null;
}
