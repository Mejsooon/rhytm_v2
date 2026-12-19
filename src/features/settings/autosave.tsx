"use client";

// Settings autosave: every change shows at once, the save follows a moment later, the state is in the top bar.
import * as React from "react";

import { cn } from "@/lib/utils";

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
// How long to wait for another click or letter before the change goes to the server
const DELAY_MS = 500;

export type SaveOutcome = { ok: true } | { ok: false; message: string };
type Status = "idle" | "saving" | "saved" | "error";

const AutosaveContext = React.createContext<{ status: Status; track: <T extends { ok: boolean }>(saving: Promise<T>) => Promise<T> }>({
  status: "idle",
  track: (saving) => saving,
});

export function AutosaveProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = React.useState<Status>("idle");
  const inFlight = React.useRef(0);
  const failed = React.useRef(false);
  const track = React.useCallback(<T extends { ok: boolean }>(saving: Promise<T>) => {
    if (inFlight.current === 0) failed.current = false;
    inFlight.current += 1;
    setStatus("saving");
    const settle = (ok: boolean) => {
      inFlight.current -= 1;
      if (!ok) failed.current = true;
      if (inFlight.current === 0) setStatus(failed.current ? "error" : "saved");
    };
    saving.then((result) => settle(result.ok), () => settle(false));
    return saving;
  }, []);
  return <AutosaveContext.Provider value={React.useMemo(() => ({ status, track }), [status, track])}>{children}</AutosaveContext.Provider>;
}

// Saves of cards that handle them on their own (calendar, notifications, vault): only the marker in the bar
export const useTrackSave = () => React.useContext(AutosaveContext).track;

const LABELS: Record<Status, string> = {
  idle: "Autozapis włączony",
  saving: "Zapisuję…",
  saved: "Zapisano · przed chwilą",
  error: "Nie zapisano",
};

export function AutosaveBadge() {
  const { status } = React.useContext(AutosaveContext);
  return (
    <span
      role="status"
      className={cn(
        "inline-flex h-7 items-center gap-2 rounded-[6px] border border-black/10 bg-white px-2.5 font-mono text-[11px] tracking-[.05em] whitespace-nowrap text-muted-foreground uppercase transition-colors duration-300",
        status === "saved" && "border-[#cfe3d5] bg-[#f3f8f4] text-[#2f5239]",
        status === "error" && "border-[#f3d4d2] bg-[#fef6f6] text-[#b42318]",
      )}
    >
      <i aria-hidden="true" className={cn("size-2 flex-none rounded-[2px] bg-[#d4d4d8]", status === "saved" && "bg-[#3f7350]", status === "error" && "bg-[#b42318]")} />
      {LABELS[status]}
    </span>
  );
}

// Card values with a save of only the changed fields. Later changes wait for the previous save, so an older one does
// not overwrite a newer one. An error reverts only the fields of that save, unless someone changed them in the
// meantime.
export function useAutosave<T extends object>(saved: T, save: (patch: Partial<T>) => Promise<SaveOutcome>) {
  const track = useTrackSave();
  const [value, setValue] = React.useState(saved);
  const [error, setError] = React.useState("");
  const savedRef = React.useRef(saved);
  const pending = React.useRef<Partial<T>>({});
  const flushing = React.useRef(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  // Server data that came during a save
  const arrived = React.useRef<T | null>(null);
  const saveRef = React.useRef(save);
  React.useLayoutEffect(() => {
    saveRef.current = save;
  });

  // New data from the server; unsaved fields stay on the screen
  const key = JSON.stringify(saved);
  React.useLayoutEffect(() => {
    if (flushing.current) {
      arrived.current = saved;
      return;
    }
    savedRef.current = saved;
    setValue({ ...saved, ...pending.current });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the server makes a new object on every render, only the content counts
  }, [key]);

  const submit = React.useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (flushing.current) return;
    flushing.current = true;
    while (Object.keys(pending.current).length > 0) {
      const patch = pending.current;
      pending.current = {};
      const result = await track(saveRef.current(patch).catch((): SaveOutcome => ({ ok: false, message: SAVE_ERROR })));
      if (result.ok) {
        savedRef.current = { ...savedRef.current, ...patch };
        // It may be from before this save
        arrived.current = null;
      } else {
        const revert = Object.fromEntries(
          (Object.keys(patch) as (keyof T)[]).filter((k) => !(k in pending.current)).map((k) => [k, savedRef.current[k]]),
        ) as Partial<T>;
        setValue((v) => ({ ...v, ...revert }));
        setError(result.message);
      }
    }
    flushing.current = false;
    if (arrived.current) {
      savedRef.current = arrived.current;
      arrived.current = null;
      setValue({ ...savedRef.current, ...pending.current });
    }
  }, [track]);

  const set = React.useCallback(
    (patch: Partial<T>) => {
      setError("");
      setValue((v) => ({ ...v, ...patch }));
      pending.current = { ...pending.current, ...patch };
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void submit(), DELAY_MS);
    },
    [submit],
  );

  // Leaving the screen (Next hides the route in <Activity>) and closing the tab must not lose a change
  React.useLayoutEffect(() => {
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (!flushing.current && Object.keys(pending.current).length === 0) return;
      void submit();
      e.preventDefault();
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      void submit();
    };
  }, [submit]);

  return { value, set, error };
}
