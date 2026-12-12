"use client";

// Stan ekranu Dziś po stronie klienta z optymistycznymi zmianami (wzorzec jak useCalendarStore).
// Plan dnia („x/y” bloków), dymek bloku i kafelki telefonu liczą się z tych samych `data.tasks`,
// więc jedno odhaczenie zmienia od razu wszystkie miejsca. Odhaczenia nawyków (web i telefon)
// zmieniają `data.checks` — listę nawyków, ich wiersze w „Przebiegu dnia” i pozycje w blokach.
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { IsoDate } from "@/components/controls/calendar-math";
import { nalozZmiane, zapiszDzien, type DayValue, type KolejkaDni } from "@/features/habits/use-habits-store";
import type { ActionResult } from "@/lib/action-result";
import type { TodayData } from "./load-today";

export type TodayChange = (data: TodayData) => TodayData;

// zrodlo = dane serwera, przy których zmiana powstała (żeby nie wchłonąć jej drugi raz do nowej bazy)
// pozycja = zadanie (id) albo nawyk (nawyk|dzień), którego dotyczy zapis
type Oczekujaca = { id: number; zmiana: TodayChange; zrodlo: TodayData; pozycja?: string };

type Stan = {
  zrodlo: TodayData; // aktualne dane z serwera
  baza: TodayData; // zrodlo + zmiany potwierdzone, zanim przyszły nowe dane
  oczekujace: Oczekujaca[];
};

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";

export function useTodayStore(initial: TodayData) {
  const [stan, setStan] = useState<Stan>({
    zrodlo: initial,
    baza: initial,
    oczekujace: [],
  });
  const licznik = useRef(0);
  // Najnowsze dane serwera: „Ponów” z toastu może przyjść po router.refresh, a domknięcie trzyma starsze
  const aktualne = useRef(initial);
  useEffect(() => {
    aktualne.current = initial;
  }, [initial]);

  // Nowe dane z serwera (np. po router.refresh) stają się bazą — Next 16 (Activity) nie montuje
  // trasy od nowa. Zmiany, których akcje jeszcze trwają, zostają nałożone na nową bazę.
  let biezacy = stan;
  if (stan.zrodlo !== initial) {
    biezacy = { zrodlo: initial, baza: initial, oczekujace: stan.oczekujace };
    setStan(biezacy);
  }

  const applyOptimistic = useCallback(
    async function zastosuj(
      zmiana: TodayChange,
      akcja: () => Promise<ActionResult>,
      // Co zrobić po udanym „Ponów” (toast z „Cofnij” itp.); wołający robi to sam po udanym pierwszym razie
      poPonowieniu?: () => void,
      // powtarzalna: zmianę można nałożyć drugi raz bez skutku, więc wchodzi też do nowszych danych serwera
      // (inaczej przepada, gdy dane z wcześniejszego zapisu przyszły w trakcie tego); ponow: własne „Ponów”
      { powtarzalna = false, ponow, pozycja }: { powtarzalna?: boolean; ponow?: () => void; pozycja?: string } = {},
    ): Promise<boolean> {
      const id = ++licznik.current;
      const zrodlo = aktualne.current;
      setStan((s) => ({
        ...s,
        oczekujace: [...s.oczekujace, { id, zmiana, zrodlo, pozycja }],
      }));

      let udane = false;
      // Nowszy wybór zastąpił ten zapis: zmiana znika bez toastu, wynik ogłosi ten nowszy
      let zastapiona = false;
      try {
        const wynik = await akcja();
        udane = wynik.ok;
        zastapiona = "superseded" in wynik;
      } catch {
        udane = false;
      }

      setStan((s) => {
        const reszta = s.oczekujace.filter((o) => o.id !== id);
        // Sukces: zmiana wchodzi do bazy, o ile baza pochodzi z tych samych danych serwera albo zmiana jest powtarzalna;
        // błąd: zmiana znika (cofnięcie) i jest toast
        return udane && (powtarzalna || s.zrodlo === zrodlo)
          ? { ...s, baza: zmiana(s.baza), oczekujace: reszta }
          : { ...s, oczekujace: reszta };
      });
      if (!udane && !zastapiona) {
        toast.error(BLAD_ZAPISU, {
          action: {
            label: "Ponów",
            onClick:
              ponow ??
              (() => void zastosuj(zmiana, akcja, poPonowieniu, { powtarzalna, pozycja }).then((ok) => ok && poPonowieniu?.())),
          },
        });
      }
      return udane;
    },
    [],
  );

  const data = biezacy.oczekujace.reduce((d, o) => o.zmiana(d), biezacy.baza);

  // Zadania i nawyki, których zapis jeszcze trwa
  const wToku = new Set(biezacy.oczekujace.map((o) => o.pozycja));

  // Odhaczenia nawyków: zapisy jednego dnia idą po kolei, wygrywa ostatni wybór
  const kolejka = useRef<KolejkaDni>(new Map());
  // Numer ostatniego wyboru dla nawyk|dzień: „Ponów” ze starszego toastu nie przywraca wyboru, który już zmieniono
  const ostatnie = useRef(new Map<string, number>());

  // true = zapisane albo zastąpione nowszym wyborem tego dnia. ponow: własne „Ponów”;
  // aktualne = false, gdy ten dzień nawyku kliknięto później i starego wyboru nie wolno już zapisać
  async function saveHabit(
    habitId: string,
    date: IsoDate,
    value: DayValue,
    ponow: (aktualne: boolean) => void = (aktualne) => {
      if (aktualne) void saveHabit(habitId, date, value);
    },
  ): Promise<boolean> {
    const klucz = `${habitId}|${date}`;
    const nr = (ostatnie.current.get(klucz) ?? 0) + 1;
    ostatnie.current.set(klucz, nr);
    let zastapiony = false;
    const udane = await applyOptimistic(
      (d) => ({ ...d, ...nalozZmiane({ checks: d.checks, progress: d.progress ?? [] }, { ...value, habitId, date }) }),
      async () => {
        const wynik = await zapiszDzien(kolejka.current, { ...value, habitId, date });
        zastapiony = "superseded" in wynik;
        return wynik;
      },
      undefined,
      {
        powtarzalna: true,
        pozycja: klucz,
        ponow: () => ponow(ostatnie.current.get(klucz) === nr),
      },
    );
    return udane || zastapiony;
  }

  return { data, wToku, applyOptimistic, saveHabit };
}
