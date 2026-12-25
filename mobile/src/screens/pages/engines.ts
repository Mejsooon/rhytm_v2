import type { PhoneFunctions } from "@/features/phone/contract";
import { createDatabaseEngine, type DatabaseEngine, type DatabaseHost, type DatabaseServer } from "@/features/pages/database-engine";
import type { LoadedDatabase } from "@/features/pages/load-page";
import { storedSettings, type StoredSettings } from "@/features/pages/page-model";

import { run } from "~/auth/session";
import type { useToast } from "~/components/toast";
import { markChanged } from "~/data/freshness";
import { isOnline, onNetwork } from "~/data/network";

const RETRY_MS = 5000;
const FUNCTIONS = ["addColumn", "addOption", "copyRows", "deleteColumn", "deletePageRows", "fillDatabase", "importRows", "insertRow", "movePageRows", "purgePageRows", "reorderFields", "restoreColumn", "restorePageRows", "saveColumn", "saveRowBody", "saveTableSettings", "setDatabase", "setRowIcon", "setRowValues"] as const satisfies readonly (keyof DatabaseServer & keyof PhoneFunctions)[];

// What a view shows, without which one is open and which groups are folded
const shapeOf = ({ views, column_widths }: StoredSettings) => JSON.stringify([views.map((view) => ({ ...view, grouping: view.grouping && { ...view.grouping, collapsed: [] } })), column_widths]);

type Loaded = { today: string; loadedAt: number; refresh: () => Promise<void> };
type Entry = { engine: DatabaseEngine; loadedAt: number; refresh: () => Promise<void> };

// Databases of the opened pages. A page and its rows show the same one, so a change on one screen is on the other.
export function createEngines(toast: ReturnType<typeof useToast>, hideToast: (message: string) => void) {
  const entries = new Map<string, Entry>();
  let shown = { id: "", message: "" };
  const notices: DatabaseHost["notices"] = {
    show(id, message, onUndo) {
      shown = { id, message };
      toast(message, onUndo);
    },
    dismiss(id) {
      if (shown.id === id) hideToast(shown.message);
    },
    error(message) {
      shown = { id: "", message: "" };
      toast(message);
    },
  };

  function add(data: LoadedDatabase, { today, loadedAt, refresh }: Loaded) {
    let savedShape = "";
    async function call(name: (typeof FUNCTIONS)[number], args: unknown[]) {
      const shape = name === "saveTableSettings" ? shapeOf(args[1] as StoredSettings) : null;
      if (!isOnline()) {
        // Looking at another view works without the internet and is not worth a warning
        if (shape && shape === savedShape) return { ok: true };
        return { ok: false, message: "Do tego potrzebujesz internetu.", code: "offline" };
      }
      const answer = await (run as (name: string, ...args: unknown[]) => ReturnType<typeof run>)(name, ...args);
      // The engine then knows that the change may have been saved
      if (!answer.ok || !("result" in answer)) throw new Error("No answer");
      const result = answer.result as { ok: boolean };
      // A copy asked for before this save can come without it
      if (result.ok) entries.get(data.id)!.loadedAt = Date.now();
      if (result.ok) markChanged();
      if (result.ok && shape) savedShape = shape;
      return result;
    }
    const server = Object.fromEntries(FUNCTIONS.map((name) => [name, (...args: unknown[]) => call(name, args)])) as unknown as DatabaseServer;
    const entry: Entry = {
      loadedAt,
      refresh,
      engine: createDatabaseEngine(data, today, {
        server,
        notices,
        dropsLostBodies: true,
        refresh: () => void entry.refresh(),
        whenOnline: () =>
          new Promise<void>((resolve) => {
            if (isOnline()) return void setTimeout(resolve, RETRY_MS);
            const stop = onNetwork(() => {
              stop();
              resolve();
            });
          }),
      }),
    };
    savedShape = shapeOf(storedSettings(entry.engine.get().settings));
    entries.set(data.id, entry);
  }

  return {
    // What waits a moment for more changes goes now
    flush: () => entries.forEach(({ engine }) => engine.get().flushBody()),
    find: (id: string) => entries.get(id)?.engine,
    // Before the first drawing. Data for a database that is already here goes through adopt().
    prepare(databases: LoadedDatabase[], loaded: Loaded) {
      for (const data of databases) if (!entries.has(data.id)) add(data, loaded);
    },
    adopt(databases: LoadedDatabase[], { today, loadedAt, refresh }: Loaded) {
      for (const data of databases) {
        const entry = entries.get(data.id);
        if (!entry) continue;
        entry.refresh = refresh;
        // A copy kept for the time without the internet can be older than what is shown
        if (loadedAt <= entry.loadedAt) continue;
        entry.loadedAt = loadedAt;
        entry.engine.adopt(data, today);
      }
    },
  };
}
export type Engines = ReturnType<typeof createEngines>;
