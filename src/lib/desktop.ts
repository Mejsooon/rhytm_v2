// What the desktop app lets the page do (desktop/src/preload.cts). The installed program may be older than the page, so
// a function added later has to be checked before use.
export type DesktopCommand = "add-block" | "log-run" | "lock-vault";

export type DesktopBridge = {
  platform: string;
  getInfo(): Promise<{ version: string; startWithSystem: boolean }>;
  // The state after the change; the system may refuse it
  setStartWithSystem(on: boolean): Promise<boolean>;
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
