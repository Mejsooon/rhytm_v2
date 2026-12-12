"use client";

// Odhaczenia i ilości nawyków po stronie klienta z optymistycznymi zmianami (wzór: use-calendar-store).
// Stan = dane z serwera z nałożonymi zmianami, które jeszcze czekają na odpowiedź akcji. Zapisy jednego dnia
// nawyku idą po kolei i wygrywa ostatni wybór, więc kolejność odpowiedzi serwera nie ma znaczenia.
import { useRef, useState } from "react";
import { toast } from "sonner";

import type { IsoDate } from "@/components/controls/calendar-math";
import { setHabitCheck, setHabitProgress } from "./actions";
import type { HabitQty, HabitsPageData } from "./load-habits";
import type { Checks } from "./model";

// Stan dnia: qty = ilość nawyku ilościowego (setHabitProgress), null = zwykłe odhaczenie (setHabitCheck)
export type DayValue = { done: boolean; qty: number | null };
type Zmiana = DayValue & { habitId: string; date: IsoDate };
type Dane = { checks: Checks; progress: HabitQty[] };

type Stan = Dane & {
  zrodlo: HabitsPageData["checks"]; // aktualne odhaczenia z serwera
  oczekujace: Zmiana[]; // najwyżej jedna na dzień nawyku
};

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";

// Lista wierszy z serwera → mapa nawyk → zbiór dat
function doMapy(lista: HabitsPageData["checks"]): Checks {
  const mapa: Checks = new Map();
  for (const { habitId, date } of lista) {
    const dni = mapa.get(habitId) ?? new Set<IsoDate>();
    dni.add(date);
    mapa.set(habitId, dni);
  }
  return mapa;
}

// Nowy stan z jedną zmianą (bez mutowania poprzedniego — React porównuje referencje)
export function nalozZmiane({ checks, progress }: Dane, z: Zmiana): Dane {
  const mapa = new Map(checks);
  const dni = new Set(checks.get(z.habitId) ?? []);
  if (z.done) dni.add(z.date);
  else dni.delete(z.date);
  mapa.set(z.habitId, dni);
  // Zwykłe odhaczenie i pełny cel kasują częściową ilość, jak akcje serwera
  const reszta = progress.filter((p) => p.habitId !== z.habitId || p.date !== z.date);
  return {
    checks: mapa,
    progress: z.qty && !z.done ? [...reszta, { habitId: z.habitId, date: z.date, qty: z.qty }] : reszta,
  };
}

export function useHabitsStore(data: HabitsPageData) {
  const [stan, setStan] = useState<Stan>(() => ({
    zrodlo: data.checks,
    checks: doMapy(data.checks),
    progress: data.progress,
    oczekujace: [],
  }));
  // Trwające zapisy: klucz nawyk|dzień → wybór, który ma pójść następny
  const zapisy = useRef(new Map<string, { nastepna: Zmiana | null; praca: Promise<boolean> }>());

  // Nowe dane z serwera (inna tożsamość tablicy) stają się bazą — Next 16 (Activity) trzyma
  // ukrytą trasę w pamięci i nie montuje jej od nowa. Zmiany w toku zostają nałożone na nową bazę.
  // Zmiany już zakończone przepadają razem ze starą bazą — to bezpieczne, bo serwer zapisał je
  // przed odświeżeniem (revalidatePath po akcji), więc nowe dane już je zawierają.
  let biezacy = stan;
  if (stan.zrodlo !== data.checks) {
    biezacy = { zrodlo: data.checks, checks: doMapy(data.checks), progress: data.progress, oczekujace: stan.oczekujace };
    setStan(biezacy);
  }
  const { checks, progress } = biezacy.oczekujace.reduce<Dane>(nalozZmiane, biezacy);

  // true = ostatni wybór tego dnia zapisany; błąd cofa zmianę i pokazuje toast
  function save(habitId: string, date: IsoDate, wartosc: DayValue): Promise<boolean> {
    const zmiana: Zmiana = { ...wartosc, habitId, date };
    const klucz = `${habitId}|${date}`;
    const inna = (o: Zmiana) => o.habitId !== habitId || o.date !== date;
    setStan((s) => ({ ...s, oczekujace: [...s.oczekujace.filter(inna), zmiana] }));

    const trwa = zapisy.current.get(klucz);
    if (trwa) {
      trwa.nastepna = zmiana;
      return trwa.praca;
    }
    const wpis: { nastepna: Zmiana | null; praca: Promise<boolean> } = { nastepna: zmiana, praca: Promise.resolve(true) };
    zapisy.current.set(klucz, wpis);
    wpis.praca = (async () => {
      let udane = true;
      for (let z = wpis.nastepna; z; z = wpis.nastepna) {
        const zapisywana = z;
        wpis.nastepna = null;
        try {
          udane = (
            await (zapisywana.qty === null
              ? setHabitCheck(habitId, date, zapisywana.done)
              : setHabitProgress(habitId, date, zapisywana.qty))
          ).ok;
        } catch {
          udane = false;
        }
        // Zapisana zmiana wchodzi do bazy, także nowszej: serwer ma już tę wartość
        const ok = udane;
        setStan((s) => ({ ...s, ...(ok && nalozZmiane(s, zapisywana)) }));
      }
      zapisy.current.delete(klucz);
      setStan((s) => ({ ...s, oczekujace: s.oczekujace.filter(inna) }));
      if (!udane) toast.error(BLAD_ZAPISU);
      return udane;
    })();
    return wpis.praca;
  }

  // Klik odwraca to, co użytkownik właśnie widzi
  const toggle = (habitId: string, date: IsoDate) =>
    save(habitId, date, { done: !(checks.get(habitId)?.has(date) ?? false), qty: null });

  return { checks, progress, save, toggle };
}
