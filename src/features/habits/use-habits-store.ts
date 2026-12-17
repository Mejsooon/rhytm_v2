"use client";

// Odhaczenia i ilości nawyków po stronie klienta z optymistycznymi zmianami (wzór: use-calendar-store).
// Stan = dane z serwera z nałożonymi zmianami, które jeszcze czekają na odpowiedź akcji. Zapisy jednego dnia
// nawyku idą po kolei i wygrywa ostatni wybór, więc kolejność odpowiedzi serwera nie ma znaczenia.
import { useRef, useState } from "react";
import { toast } from "sonner";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { ActionResult } from "@/lib/action-result";
import { setHabitCheck, setHabitProgress } from "./actions";
import type { HabitQty, HabitsPageData } from "./load-habits";
import type { Checks } from "./model";

// Stan dnia: qty = ilość nawyku ilościowego (setHabitProgress), null = zwykłe odhaczenie (setHabitCheck)
// undoes = zapis, który „Cofnij” odwraca: znów odhaczony dzień dostaje minuty, które tamten zdjął
export type DayValue = { done: boolean; qty: number | null; undoes?: Promise<{ removedMinutes?: number }> };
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
  // Zwykłe odhaczenie kasuje ilość, jak akcje serwera; wpisana zostaje, także minuty ponad cel
  const reszta = progress.filter((p) => p.habitId !== z.habitId || p.date !== z.date);
  return {
    checks: mapa,
    progress: z.qty ? [...reszta, { habitId: z.habitId, date: z.date, qty: z.qty }] : reszta,
  };
}

// Kolejka zapisów: klucz nawyk|dzień → wybór, który czeka na koniec trwającego zapisu
type Wpis = { czeka: { zmiana: Zmiana; koniec: (w: WynikDnia) => void } | null };
export type KolejkaDni = Map<string, Wpis>;
// superseded = jest nowszy wybór tego dnia, więc ten nie ma już nic do ogłoszenia (bez toastu)
export type WynikDnia = (ActionResult & { removedMinutes?: number }) | { ok: false; message: string; superseded: true };
const ZASTAPIONY = { ok: false, message: "", superseded: true } as const;

// Zapis dnia nawyku, wspólny dla Nawyków, Kalendarza i Dziś: zapisy jednego dnia idą po kolei,
// a z czekających kliknięć wysyła się tylko najnowsze.
export function zapiszDzien(kolejka: KolejkaDni, zmiana: Zmiana): Promise<WynikDnia> {
  const klucz = `${zmiana.habitId}|${zmiana.date}`;
  return new Promise((koniec) => {
    const trwa = kolejka.get(klucz);
    if (trwa) {
      trwa.czeka?.koniec(ZASTAPIONY);
      trwa.czeka = { zmiana, koniec };
      return;
    }
    const wpis: Wpis = { czeka: { zmiana, koniec } };
    kolejka.set(klucz, wpis);
    void (async () => {
      for (let t = wpis.czeka; t; t = wpis.czeka) {
        wpis.czeka = null;
        const { habitId, date, done, qty, undoes } = t.zmiana;
        // Cofany zapis tego dnia już się skończył (szedł wcześniej w tej kolejce), więc to nie czeka na sieć
        const minuty = undoes && (await undoes).removedMinutes;
        let wynik: WynikDnia;
        try {
          // Przekierowanie na logowanie może oddać pusty wynik
          wynik = (await (qty !== null
            ? setHabitProgress(habitId, date, qty)
            : minuty === undefined
              ? setHabitCheck(habitId, date, done)
              : setHabitCheck(habitId, date, done, minuty))) ?? {
            ok: false,
            message: BLAD_ZAPISU,
          };
        } catch {
          wynik = { ok: false, message: BLAD_ZAPISU };
        }
        t.koniec(!wynik.ok && wpis.czeka ? ZASTAPIONY : wynik);
      }
      kolejka.delete(klucz);
    })();
  });
}

export function useHabitsStore(data: HabitsPageData) {
  const [stan, setStan] = useState<Stan>(() => ({
    zrodlo: data.checks,
    checks: doMapy(data.checks),
    progress: data.progress,
    oczekujace: [],
  }));
  const kolejka = useRef<KolejkaDni>(new Map());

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

  // ok = zapisane albo zastąpione nowszym wyborem; błąd cofa zmianę i pokazuje toast
  async function save(habitId: string, date: IsoDate, wartosc: DayValue): Promise<{ ok: boolean; removedMinutes?: number }> {
    const zmiana: Zmiana = { ...wartosc, habitId, date };
    setStan((s) => ({
      ...s,
      oczekujace: [...s.oczekujace.filter((o) => o.habitId !== habitId || o.date !== date), zmiana],
    }));
    const wynik = await zapiszDzien(kolejka.current, zmiana);
    // Zapisana zmiana wchodzi do bazy, także nowszej: serwer ma już tę wartość
    setStan((s) => ({
      ...s,
      ...(wynik.ok && nalozZmiane(s, zmiana)),
      oczekujace: s.oczekujace.filter((o) => o !== zmiana),
    }));
    if (wynik.ok) return wynik;
    if ("superseded" in wynik) return { ok: true };
    toast.error(BLAD_ZAPISU);
    return { ok: false };
  }

  // Klik odwraca to, co użytkownik właśnie widzi
  const toggle = (habitId: string, date: IsoDate) =>
    save(habitId, date, { done: !(checks.get(habitId)?.has(date) ?? false), qty: null });

  return { checks, progress, save, toggle };
}
