"use client";

// Autozapis Ustawień: każda zmiana od razu na ekranie, zapis chwilę później, stan w górnym pasku.
import * as React from "react";

import { cn } from "@/lib/utils";

const BLAD = "Nie udało się zapisać. Spróbuj ponownie.";
// Tyle czekamy na kolejny klik albo literę, zanim zmiana pójdzie na serwer
const ZWLOKA_MS = 500;

export type SaveOutcome = { ok: true } | { ok: false; message: string };
type Stan = "idle" | "saving" | "saved" | "error";

const Kontekst = React.createContext<{ stan: Stan; track: <T extends { ok: boolean }>(zapis: Promise<T>) => Promise<T> }>({
  stan: "idle",
  track: (zapis) => zapis,
});

export function AutosaveProvider({ children }: { children: React.ReactNode }) {
  const [stan, setStan] = React.useState<Stan>("idle");
  const wToku = React.useRef(0);
  const blad = React.useRef(false);
  const track = React.useCallback(<T extends { ok: boolean }>(zapis: Promise<T>) => {
    if (wToku.current === 0) blad.current = false;
    wToku.current += 1;
    setStan("saving");
    const koniec = (ok: boolean) => {
      wToku.current -= 1;
      if (!ok) blad.current = true;
      if (wToku.current === 0) setStan(blad.current ? "error" : "saved");
    };
    zapis.then((w) => koniec(w.ok), () => koniec(false));
    return zapis;
  }, []);
  return <Kontekst.Provider value={React.useMemo(() => ({ stan, track }), [stan, track])}>{children}</Kontekst.Provider>;
}

// Zapisy kart z własną obsługą (Kalendarz, Powiadomienia, Sejf): tylko znacznik w pasku
export const useTrackSave = () => React.useContext(Kontekst).track;

const NAPISY: Record<Stan, string> = {
  idle: "Autozapis włączony",
  saving: "Zapisuję…",
  saved: "Zapisano · przed chwilą",
  error: "Nie zapisano",
};

export function AutosaveBadge() {
  const { stan } = React.useContext(Kontekst);
  return (
    <span
      role="status"
      className={cn(
        "inline-flex h-7 items-center gap-2 rounded-[6px] border border-black/10 bg-white px-2.5 font-mono text-[11px] tracking-[.05em] whitespace-nowrap text-muted-foreground uppercase transition-colors duration-300",
        stan === "saved" && "border-[#cfe3d5] bg-[#f3f8f4] text-[#2f5239]",
        stan === "error" && "border-[#f3d4d2] bg-[#fef6f6] text-[#b42318]",
      )}
    >
      <i aria-hidden="true" className={cn("size-2 flex-none rounded-[2px] bg-[#d4d4d8]", stan === "saved" && "bg-[#3f7350]", stan === "error" && "bg-[#b42318]")} />
      {NAPISY[stan]}
    </span>
  );
}

// Wartości karty z zapisem samych zmienionych pól. Kolejne zmiany czekają na poprzedni zapis, więc starsza nie nadpisze nowszej.
// Błąd cofa tylko pola tego zapisu, o ile nikt ich w międzyczasie nie zmienił.
export function useAutosave<T extends object>(saved: T, save: (patch: Partial<T>) => Promise<SaveOutcome>) {
  const track = useTrackSave();
  const [value, setValue] = React.useState(saved);
  const [error, setError] = React.useState("");
  const zapisane = React.useRef(saved);
  const czeka = React.useRef<Partial<T>>({});
  const leci = React.useRef(false);
  const zegar = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const zapisz = React.useRef(save);
  React.useLayoutEffect(() => {
    zapisz.current = save;
  });

  // Nowe dane z serwera; niezapisane pola zostają na ekranie
  const klucz = JSON.stringify(saved);
  React.useLayoutEffect(() => {
    if (leci.current) return;
    zapisane.current = saved;
    setValue({ ...saved, ...czeka.current });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- serwer przy każdym renderze tworzy nowy obiekt, liczy się treść
  }, [klucz]);

  const wyslij = React.useCallback(async () => {
    if (zegar.current) clearTimeout(zegar.current);
    zegar.current = null;
    if (leci.current) return;
    leci.current = true;
    while (Object.keys(czeka.current).length > 0) {
      const patch = czeka.current;
      czeka.current = {};
      const wynik = await track(zapisz.current(patch).catch((): SaveOutcome => ({ ok: false, message: BLAD })));
      if (wynik.ok) {
        zapisane.current = { ...zapisane.current, ...patch };
      } else {
        const cofnij = Object.fromEntries(
          (Object.keys(patch) as (keyof T)[]).filter((k) => !(k in czeka.current)).map((k) => [k, zapisane.current[k]]),
        ) as Partial<T>;
        setValue((v) => ({ ...v, ...cofnij }));
        setError(wynik.message);
      }
    }
    leci.current = false;
  }, [track]);

  const set = React.useCallback(
    (patch: Partial<T>) => {
      setError("");
      setValue((v) => ({ ...v, ...patch }));
      czeka.current = { ...czeka.current, ...patch };
      if (zegar.current) clearTimeout(zegar.current);
      zegar.current = setTimeout(() => void wyslij(), ZWLOKA_MS);
    },
    [wyslij],
  );

  // Wyjście z ekranu (Next chowa trasę w <Activity>) i zamknięcie karty nie mogą zgubić zmiany
  React.useLayoutEffect(() => {
    const przed = (e: BeforeUnloadEvent) => {
      if (!leci.current && Object.keys(czeka.current).length === 0) return;
      void wyslij();
      e.preventDefault();
    };
    window.addEventListener("beforeunload", przed);
    return () => {
      window.removeEventListener("beforeunload", przed);
      void wyslij();
    };
  }, [wyslij]);

  return { value, set, error };
}
