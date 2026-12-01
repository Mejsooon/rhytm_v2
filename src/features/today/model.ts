// Dziś: kafelki tygodnia i dnia, plan dnia, blok „Teraz”, chipy szybkiego dodawania
// i przejście ze stanu pustego — czyste funkcje. Daty to 'YYYY-MM-DD', godziny to minuty
// od północy w strefie profilu (dostają je z zewnątrz jako `today` i `nowMin`).
import type { IsoDate } from "@/components/controls/calendar-math";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import { DNI_SKROT } from "@/features/calendar/mobile/pl";
import type { Occurrence } from "@/features/calendar/occurrences";
import {
  addDays,
  isoWeekNumber,
  viewRange,
  weekdayOf,
} from "@/features/calendar/view-range";
import {
  currentStreak,
  dayStats,
  isPlanned,
  scheduleOn,
  type Checks,
  type Habit,
} from "@/features/habits/model";
import { sleepMinutes, type SleepLog } from "@/features/habits/sleep";
import {
  SPORT_COLOR,
  weekStats,
  type RunKind,
  type SportItem,
} from "@/features/sport/model";
import { occurrenceProgress, type TaskRow } from "@/features/tasks/model";

// Numer tygodnia ISO 8601 — ten sam co w kalendarzu
export { isoWeekNumber } from "@/features/calendar/view-range";

// Kolor bloku bez kategorii — jak w siatce kalendarza
const KOLOR_BRAK = "#a3a3a3";

// Pierwszy dzień tygodnia, w którym leży `today`
export function weekStart(today: IsoDate, start: "mon" | "sun"): IsoDate {
  return viewRange("tydzien", today, start).from;
}

export type WeekTiles = {
  tasks: {
    done: number;
    total: number;
    percent: number | null; // null = brak zadań w tygodniu
    todayDone: number;
    todayTotal: number;
  };
  habits: { percent: number | null; above70: number; plannedDays: number };
  sleep: {
    avgMin: number | null;
    goalMin: number;
    nightsAtGoal: number;
    nights: number;
  };
  run: {
    km: number;
    goalKm: number | null; // null = cel km wyłączony
    nextRun: {
      date: IsoDate;
      startMin: number;
      distanceKm: number | null;
    } | null;
  };
  workouts: {
    done: number;
    total: number;
    // Zaplanowane treningi od teraz do końca tygodnia, rosnąco
    upcoming: { kind: "run" | "gym" | "other"; date: IsoDate; startMin: number }[];
  };
  // Słupki kafelków: 7 wartości od weekStartDate, null dla dni po dziś
  days: {
    tasks: (number | null)[]; // zrobione zadania z due_date tego dnia
    habits: ({ done: number; planned: number } | null)[];
    sleep: (number | null)[]; // minuty snu nocy (data pobudki); null też bez wpisu
    km: (number | null)[]; // km wykonanych biegów (z dystansem i czasem, jak weekStats)
    workouts: (number | null)[]; // wykonane treningi
  };
};

// Karta „Ten tydzień”: 7 dni od weekStartDate
export function weekTiles(input: {
  today: IsoDate;
  nowMin: number;
  weekStartDate: IsoDate;
  tasks: TaskRow[];
  habits: Habit[];
  checks: Checks;
  sleepLogs: SleepLog[];
  sleepGoalMin: number;
  sportItems: SportItem[];
  kmGoalOn: boolean;
  weeklyKmGoal: number;
  workoutsGoalOn: boolean;
  weeklyWorkoutsGoal: number;
}): WeekTiles {
  const { today, nowMin, weekStartDate } = input;
  const koniec = addDays(weekStartDate, 6);

  // Zadania: wszystkie z due_date w tygodniu (każde należy do wystąpienia bloku);
  // zaległe sprzed tygodnia i bez daty się nie liczą
  let zadaniaZrobione = 0;
  let zadaniaWszystkie = 0;
  let dzisZrobione = 0;
  let dzisWszystkie = 0;
  // Dni tygodnia: indeks 0 = weekStartDate; dni po dziś to null
  const dni = Array.from({ length: 7 }, (_, i) => addDays(weekStartDate, i));
  const zadaniaDni: (number | null)[] = dni.map((d) => (d <= today ? 0 : null));
  for (const z of input.tasks) {
    if (z.due_date === null) continue;
    if (z.due_date < weekStartDate || z.due_date > koniec) continue;
    zadaniaWszystkie++;
    if (z.done) zadaniaZrobione++;
    const i = dni.indexOf(z.due_date);
    const dotad = zadaniaDni[i];
    if (z.done && dotad !== null) zadaniaDni[i] = dotad + 1;
    if (z.due_date === today) {
      dzisWszystkie++;
      if (z.done) dzisZrobione++;
    }
  }

  // Nawyki: średnia % dni z planem od początku tygodnia do dziś włącznie.
  // Uśredniamy nieokrąglone proporcje (jak last30Comparison), „powyżej 70” wg % dnia.
  let sumaProporcji = 0;
  let dniZPlanem = 0;
  let powyzej70 = 0;
  const nawykiDni: ({ done: number; planned: number } | null)[] = dni.map(
    () => null,
  );
  for (let d = weekStartDate; d <= koniec && d <= today; d = addDays(d, 1)) {
    const dzien = dayStats(input.habits, input.checks, d, today);
    nawykiDni[dni.indexOf(d)] =
      dzien.percent === null
        ? { done: 0, planned: 0 }
        : { done: dzien.done, planned: dzien.planned };
    if (dzien.percent === null) continue;
    sumaProporcji += dzien.done / dzien.planned;
    dniZPlanem++;
    if (dzien.percent > 70) powyzej70++;
  }

  // Sen: wpisy z datą (dzień pobudki) w tygodniu; jeden wpis na noc (pierwszy wygrywa)
  const noce = new Set<IsoDate>();
  let sumaSnu = 0;
  let nocyZCelem = 0;
  const senDni: (number | null)[] = dni.map(() => null);
  for (const log of input.sleepLogs) {
    if (log.date < weekStartDate || log.date > koniec || noce.has(log.date))
      continue;
    const minuty = sleepMinutes(log.sleptAt, log.wokeAt);
    if (minuty === null) continue;
    noce.add(log.date);
    if (log.date <= today) senDni[dni.indexOf(log.date)] = minuty;
    sumaSnu += minuty;
    if (minuty >= input.sleepGoalMin) nocyZCelem++;
  }

  // Sport: wykonane z weekStats. Zaplanowane do mianownika „Treningi” liczą się od dziś
  // (cały dzisiejszy dzień, także plan o minionej godzinie) do końca tygodnia;
  // najbliższy bieg liczy się od teraz.
  const biegi = input.sportItems.filter((i) => i.kind === "run");
  const statystyki = weekStats(input.sportItems, weekStartDate);
  let nextRun: WeekTiles["run"]["nextRun"] = null;
  let zaplanowane = 0;
  const nadchodzace: WeekTiles["workouts"]["upcoming"] = [];
  const kmDni: (number | null)[] = dni.map((d) => (d <= today ? 0 : null));
  const treningiDni: (number | null)[] = dni.map((d) =>
    d <= today ? 0 : null,
  );
  for (const i of input.sportItems) {
    if (i.date < weekStartDate || i.date > koniec) continue;
    // Wykonane: słupki dni (jak weekStats: km tylko z dystansem i czasem)
    if (!i.planned) {
      const d = dni.indexOf(i.date);
      const ileTreningow = treningiDni[d];
      if (ileTreningow !== null) treningiDni[d] = ileTreningow + 1;
      const ileKm = kmDni[d];
      if (
        i.kind === "run" &&
        i.distanceKm !== null &&
        i.durationS !== null &&
        ileKm !== null
      ) {
        kmDni[d] = ileKm + i.distanceKm;
      }
      continue;
    }
    if (i.date < today) continue;
    zaplanowane++;
    if (i.date === today && i.startMin < nowMin) continue;
    nadchodzace.push({ kind: i.kind, date: i.date, startMin: i.startMin });
    if (i.kind !== "run") continue;
    const wczesniej =
      nextRun === null ||
      i.date < nextRun.date ||
      (i.date === nextRun.date && i.startMin < nextRun.startMin);
    if (wczesniej)
      nextRun = {
        date: i.date,
        startMin: i.startMin,
        distanceKm: i.distanceKm,
      };
  }
  nadchodzace.sort((a, b) =>
    a.date === b.date ? a.startMin - b.startMin : a.date < b.date ? -1 : 1,
  );
  const zPlanu = statystyki.done + zaplanowane;

  return {
    tasks: {
      done: zadaniaZrobione,
      total: zadaniaWszystkie,
      percent:
        zadaniaWszystkie === 0
          ? null
          : Math.round((zadaniaZrobione / zadaniaWszystkie) * 100),
      todayDone: dzisZrobione,
      todayTotal: dzisWszystkie,
    },
    habits: {
      percent:
        dniZPlanem === 0
          ? null
          : Math.round((sumaProporcji / dniZPlanem) * 100),
      above70: powyzej70,
      plannedDays: dniZPlanem,
    },
    sleep: {
      avgMin: noce.size === 0 ? null : Math.round(sumaSnu / noce.size),
      goalMin: input.sleepGoalMin,
      nightsAtGoal: nocyZCelem,
      nights: noce.size,
    },
    run: {
      km: weekStats(biegi, weekStartDate).km,
      goalKm: input.kmGoalOn ? input.weeklyKmGoal : null,
      nextRun,
    },
    workouts: {
      done: statystyki.done,
      total: input.workoutsGoalOn
        ? Math.max(zPlanu, input.weeklyWorkoutsGoal)
        : zPlanu,
      upcoming: nadchodzace,
    },
    days: {
      tasks: zadaniaDni,
      habits: nawykiDni,
      sleep: senDni,
      km: kmDni,
      workouts: treningiDni,
    },
  };
}

export type PlanItem = {
  key: string;
  kind: "block" | "run" | "gym" | "other";
  title: string;
  startMin: number;
  endMin: number; // najwyżej 1440 (trening przez północ jest ucięty)
  color: string;
  categoryName: string | null;
  planned: boolean; // trening zaplanowany (nie wykonany); bloki zawsze false
  tasksDone: number;
  tasksTotal: number;
  occurrence: Occurrence | null; // tylko dla bloków
  sportKey: string | null; // tylko dla treningów (klucz do /sport?wybrany=)
};

// Plan dnia: wystąpienia bloków z dziś (z wyjątkami — tak je daje expandOccurrences)
// i treningi z dziś, posortowane po godzinie
export function dayPlan(
  occurrences: Occurrence[],
  categories: CategoryRow[],
  tasks: TaskRow[],
  sportItems: SportItem[],
  today: IsoDate,
): PlanItem[] {
  const wynik: PlanItem[] = [];

  // Blok nie przechodzi przez północ (schemas.ts i actions.ts to blokują), więc nie ma
  // „ogona” wczorajszego bloku na dziś — wystarczą wystąpienia z datą dziś, jak w siatce kalendarza.
  for (const o of occurrences) {
    if (o.date !== today) continue;
    const kat = categories.find((k) => k.id === o.categoryId) ?? null;
    // Zadania wystąpienia są przypięte do ORYGINALNEJ daty. Occurrence nie ma osobnego pola
    // na nią — jest tylko w kluczu `${blockId}:${date}` (occurrences.ts), więc bierzemy
    // ostatnie 10 znaków, a nie pole zadania `occurrence_date` w nowej dacie. `o.date` to data po przesunięciu.
    const postep = occurrenceProgress(tasks, o.blockId, o.key.slice(-10));
    wynik.push({
      key: o.key,
      kind: "block",
      title: o.title,
      startMin: o.startMin,
      endMin: Math.min(o.startMin + o.durationMin, 1440),
      color: kat?.color ?? KOLOR_BRAK,
      categoryName: kat?.name ?? null,
      planned: false,
      tasksDone: postep.done,
      tasksTotal: postep.total,
      occurrence: o,
      sportKey: null,
    });
  }

  for (const i of sportItems) {
    if (i.date !== today) continue;
    wynik.push({
      key: i.key,
      kind: i.kind,
      title: i.title,
      startMin: i.startMin,
      endMin: Math.min(i.startMin + i.durationMin, 1440),
      color: SPORT_COLOR,
      categoryName: "Sport",
      planned: i.planned,
      tasksDone: 0,
      tasksTotal: 0,
      occurrence: null,
      sportKey: i.key,
    });
  }

  wynik.sort((a, b) => a.startMin - b.startMin);
  return wynik;
}

// Blok „Teraz”: pierwszy blok, dla którego start ≤ teraz < koniec; treningi się nie liczą
export function nowItem(plan: PlanItem[], nowMin: number): PlanItem | null {
  return (
    plan.find(
      (p) => p.kind === "block" && p.startMin <= nowMin && nowMin < p.endMin,
    ) ?? null
  );
}

// Kafelki 2×2 na telefonie: nawyki i zadania tylko z dziś, sen z ostatniej nocy, km w tygodniu
export function todayTiles(input: {
  today: IsoDate;
  weekStartDate: IsoDate;
  habits: Habit[];
  checks: Checks;
  sleepLogs: SleepLog[];
  tasks: TaskRow[];
  sportItems: SportItem[];
  kmGoalOn: boolean;
  weeklyKmGoal: number;
}): {
  habitsDone: number;
  habitsTotal: number;
  sleepMin: number | null;
  tasksDone: number;
  tasksTotal: number;
  km: number;
  goalKm: number | null;
} {
  const { today } = input;
  const nawyki = dayStats(input.habits, input.checks, today, today);

  // Ostatnia noc = wpis z datą pobudki dziś
  const wpis = input.sleepLogs.find((l) => l.date === today) ?? null;

  // Tylko zadania z terminem dziś — zaległe się nie liczą
  let tasksDone = 0;
  let tasksTotal = 0;
  for (const z of input.tasks) {
    if (z.due_date !== today) continue;
    tasksTotal++;
    if (z.done) tasksDone++;
  }

  const biegi = input.sportItems.filter((i) => i.kind === "run");
  return {
    habitsDone: nawyki.done,
    habitsTotal: nawyki.planned,
    sleepMin: wpis ? sleepMinutes(wpis.sleptAt, wpis.wokeAt) : null,
    tasksDone,
    tasksTotal,
    km: weekStats(biegi, input.weekStartDate).km,
    goalKm: input.kmGoalOn ? input.weeklyKmGoal : null,
  };
}

export type QuickKind = "block" | "run" | "gym" | "other" | "sleep" | "habit";

// Chipy „Kiedy” w szybkim dodawaniu, zależnie od typu
export function quickWhenOptions(
  kind: QuickKind,
  today: IsoDate,
  nowMin: number,
  weekStartPref: "mon" | "sun",
): { label: string; date: IsoDate | null; startMin: number | null }[] {
  if (kind === "habit" || kind === "sleep") return [];

  const jutro = addDays(today, 1);
  // Pierwszy dzień NASTĘPNEGO tygodnia wg week_start
  const nastepnyTydzien = addDays(weekStart(today, weekStartPref), 7);
  const etykieta = `${weekStartPref === "mon" ? "Pn" : "Nd"} ${nastepnyTydzien.slice(8, 10)}.${nastepnyTydzien.slice(5, 7)}`;

  // Blok i bieg: „Dziś” = następna pełna godzina; od 23:00 nie ma już pełnej godziny dziś,
  // więc chip daje jutro 08:00 (bez godzin po północy z dzisiejszą datą)
  const pelna = Math.floor(nowMin / 60) * 60 + 60;
  const dzis =
    pelna < 1440
      ? { label: "Dziś", date: today, startMin: pelna }
      : { label: "Dziś", date: jutro, startMin: 8 * 60 };
  const godzinaJutro = kind === "block" ? 9 * 60 : 18 * 60;

  const wynik: {
    label: string;
    date: IsoDate | null;
    startMin: number | null;
  }[] = [dzis];
  // „Dziś 18:00” tylko wtedy, gdy chip „Dziś” wypada przed 18:00 (od 17:00 „Dziś” to już
  // 18:00 albo później, więc drugi chip byłby duplikatem lub przeszłością)
  if (dzis.date === today && pelna < 18 * 60) {
    wynik.push({ label: "Dziś 18:00", date: today, startMin: 18 * 60 });
  }
  wynik.push({ label: "Jutro", date: jutro, startMin: godzinaJutro });
  wynik.push({
    label: etykieta,
    date: nastepnyTydzien,
    startMin: godzinaJutro,
  });
  return wynik;
}

// Szybki bieg z tekstu: dystans = pierwsza liczba przed „km” (przecinek dozwolony),
// rodzaj ze słów; domyślnie spokojny
export function parseQuickRun(text: string): {
  distanceKm: number | null;
  kind: RunKind;
} {
  const maly = text.toLowerCase();
  const liczba = maly.match(/(\d+(?:[.,]\d+)?)\s*km/);
  const distanceKm = liczba ? Number(liczba[1].replace(",", ".")) : null;

  // Rodzaj: słowo, które w tekście występuje najwcześniej („tempo potem spokojnie” → tempo)
  const slowa: [string, RunKind][] = [
    ["spokojn", "easy"],
    ["tempo", "tempo"],
    ["interwał", "intervals"],
    ["dług", "long"],
    ["zawod", "race"],
  ];
  let kind: RunKind = "easy";
  let najwczesniej = -1;
  for (const [slowo, rodzaj] of slowa) {
    const gdzie = maly.indexOf(slowo);
    if (gdzie === -1) continue;
    if (najwczesniej === -1 || gdzie < najwczesniej) {
      najwczesniej = gdzie;
      kind = rodzaj;
    }
  }

  return { distanceKm, kind };
}

// Karta „Ten tydzień” (wariant F): 4 wiersze z gotowymi tekstami. Liczy z `weekTiles`,
// więc dostaje to samo wejście. `percent` to pasek 0–100.
export type WeekBar = {
  label: "Treningi" | "Bieg" | "Nawyki" | "Sen";
  value: string; // duża liczba, np. „2”, „10”, „78 %”, „7:25”
  unit: string; // szary dopisek, np. „/ 4”, „/ 25 km”, „dni z celem”
  percent: number;
  right: string; // prawa kolumna
  // Zmiana wobec tych samych dni poprzedniego tygodnia (web); null = nie ma czego porównać
  delta: { text: string; dir: "up" | "down" | "same" } | null;
  // Prawa kolumna na webie, gdy inna niż na telefonie
  webRight?: string;
};

// Plakietka „+1 vs tydz. 46” / „−4 km vs tydz. 46” / „bez zmian”
function zmiana(
  roznica: number | null,
  jednostka: string,
  tydzien: number,
): WeekBar["delta"] {
  if (roznica === null) return null;
  const r = Math.round(roznica * 10) / 10;
  if (r === 0) return { text: "bez zmian", dir: "same" };
  const liczba = String(Math.abs(r)).replace(".", ",");
  return {
    text: `${r > 0 ? "+" : "−"}${liczba}${jednostka} vs tydz. ${tydzien}`,
    dir: r > 0 ? "up" : "down",
  };
}

export function weekBars(input: Parameters<typeof weekTiles>[0]): WeekBar[] {
  const t = weekTiles(input);
  // Poprzedni tydzień tylko do tego samego dnia, żeby porównywać równe okresy
  const wtedy = addDays(input.today, -7);
  const poprzedni = weekTiles({
    ...input,
    today: wtedy,
    weekStartDate: addDays(input.weekStartDate, -7),
    tasks: [],
    sportItems: input.sportItems.filter((i) => i.date <= wtedy),
    sleepLogs: input.sleepLogs.filter((l) => l.date <= wtedy),
  });
  const tydzien = isoWeekNumber(wtedy);
  const dzis = dayStats(input.habits, input.checks, input.today, input.today);
  // Pasek: zaokrąglony procent z zakresu 0–100 (cel 0 → pusty pasek)
  const procent = (czesc: number, calosc: number) =>
    calosc <= 0
      ? 0
      : Math.min(100, Math.max(0, Math.round((czesc / calosc) * 100)));
  // Km bez zbędnego zera, z przecinkiem: „10”, „7,5”
  const km = (v: number) => String(Math.round(v * 10) / 10).replace(".", ",");
  // Czas „h:mm”
  const hmm = (minuty: number) =>
    `${Math.floor(minuty / 60)}:${String(minuty % 60).padStart(2, "0")}`;

  // Treningi: cel wyłączony → sama liczba wykonanych
  const treningiCel = input.workoutsGoalOn;
  const treningiBrakuje = Math.max(0, t.workouts.total - t.workouts.done);

  // Bieg: cel wyłączony (goalKm null) → sama liczba km. „Cel osiągnięty” tylko przy surowym
  // km ≥ cel (24,96 z 25 to jeszcze nie cel); brakujące km zaokrąglone w górę do 0,1
  // (odjęcie 1e-9 chroni przed błędem ułamków, np. 15,000000000000002 → 15,1)
  const biegCel = t.run.goalKm;
  const biegOsiagniety = biegCel !== null && t.run.km >= biegCel;
  const biegBrakuje =
    biegCel === null || biegOsiagniety
      ? 0
      : Math.ceil((biegCel - t.run.km) * 10 - 1e-9) / 10;

  // Sen: średnia wobec celu, nie więcej niż 100 %
  const sen = t.sleep;

  return [
    {
      label: "Treningi",
      value: String(t.workouts.done),
      unit: treningiCel ? `/ ${t.workouts.total}` : "",
      percent: treningiCel ? procent(t.workouts.done, t.workouts.total) : 0,
      right: !treningiCel
        ? "—"
        : treningiBrakuje === 0
          ? "cel osiągnięty"
          : `jeszcze ${treningiBrakuje}`,
      delta: zmiana(t.workouts.done - poprzedni.workouts.done, "", tydzien),
    },
    {
      label: "Bieg",
      value: km(t.run.km),
      unit: biegCel === null ? "km" : `/ ${km(biegCel)} km`,
      // Przed celem pasek najwyżej 99 % (zaokrąglenie nie może udawać pełnego paska)
      percent:
        biegCel === null
          ? 0
          : biegOsiagniety
            ? procent(t.run.km, biegCel)
            : Math.min(99, procent(t.run.km, biegCel)),
      right:
        biegCel === null
          ? "—"
          : biegOsiagniety
            ? "cel osiągnięty"
            : `jeszcze ${km(Math.max(0.1, biegBrakuje))} km`,
      delta: zmiana(t.run.km - poprzedni.run.km, " km", tydzien),
    },
    {
      label: "Nawyki",
      value: `${t.habits.percent ?? 0} %`,
      unit: "dni z celem",
      percent: procent(t.habits.percent ?? 0, 100),
      right: "—",
      webRight: dzis.planned > 0 ? `${dzis.done} z ${dzis.planned} dziś` : "—",
      delta: zmiana(
        t.habits.percent === null || poprzedni.habits.percent === null
          ? null
          : t.habits.percent - poprzedni.habits.percent,
        " pkt",
        tydzien,
      ),
    },
    {
      label: "Sen",
      value: sen.avgMin === null ? "—" : hmm(sen.avgMin),
      unit: `/ ${hmm(sen.goalMin)} śr.`,
      percent: sen.avgMin === null ? 0 : procent(sen.avgMin, sen.goalMin),
      right:
        sen.nights === 0
          ? "brak wpisów"
          : `${sen.nightsAtGoal} z ${sen.nights} nocy ≥ cel`,
      delta: zmiana(
        sen.avgMin === null || poprzedni.sleep.avgMin === null
          ? null
          : sen.avgMin - poprzedni.sleep.avgMin,
        " min",
        tydzien,
      ),
    },
  ];
}

export type TodayHabit = {
  id: string;
  name: string;
  done: boolean;
  streak: { value: number; unit: "days" | "weeks" };
  streakLabel: string;
  hot: boolean; // passa ≥ 3: płomień w kolorze #c2410c
  // Cel ilościowy (okienko z ilością zamiast samego odhaczenia)
  goal?: { qty: number; unit: string };
};

// Nawyki na dziś (z włączonym „pokaż na Dziś”): zaplanowane na dziś (codziennie / dni tygodnia) i X/tydz.,
// w kolejności z wejścia (jak w module Nawyki)
export function todayHabits(input: {
  today: IsoDate;
  weekStart: "mon" | "sun";
  habits: Habit[];
  checks: Checks;
}): TodayHabit[] {
  const wynik: TodayHabit[] = [];
  for (const h of input.habits) {
    // Nawyk ukryty w module Nawyki („pokaż na Dziś” wyłączone) nie trafia na listę
    if (!h.showOnToday) continue;
    const wersja = scheduleOn(h, input.today);
    if (wersja === null) continue;
    if (wersja.type !== "times_per_week" && !isPlanned(h, input.today)) {
      continue;
    }
    const passa = currentStreak(h, input.checks, input.today, input.weekStart);
    const v = passa.value;
    const etykieta =
      v === 0
        ? "zacznij passę"
        : passa.unit === "weeks"
          ? `${v} tyg. z rzędu`
          : v === 1
            ? "1 dzień z rzędu"
            : `${v} dni z rzędu`;
    wynik.push({
      id: h.id,
      name: h.name,
      done: input.checks.get(h.id)?.has(input.today) ?? false,
      streak: { value: v, unit: passa.unit },
      streakLabel: etykieta,
      hot: v >= 3,
      ...(h.goalQty && h.goalUnit ? { goal: { qty: h.goalQty, unit: h.goalUnit } } : {}),
    });
  }
  return wynik;
}

export type DayPlanRow =
  | {
      type: "gap";
      startMin: number;
      endMin: number;
      label: string; // „30 min wolne”, „1 h wolne”, „1 h 30 min wolne”, „24 h wolne”
      big: boolean; // ≥ 180 min
    }
  | { type: "item"; item: PlanItem };

// Wiersze planu dnia: wpisy (z `dayPlan`, rosnąco po starcie) poprzedzielane przerwami.
// Przerwa to odcinek 0–1440 bez żadnego wpisu; nakładające się wpisy łączą się w jedno pokrycie.
// Zakres siatki: godziny aktywne rozszerzone o wpisy, które się w nich nie mieszczą
export function dayPlanRange(
  plan: PlanItem[],
  fromHour: number,
  toHour: number,
): { from: number; to: number } {
  return {
    from: Math.min(
      fromHour * 60,
      ...plan.map((p) => Math.floor(p.startMin / 60) * 60),
    ),
    to: Math.max(toHour * 60, ...plan.map((p) => Math.ceil(p.endMin / 60) * 60)),
  };
}

export function dayPlanRows(
  plan: PlanItem[],
  od = 0,
  koniec = 1440,
): DayPlanRow[] {
  const wiersze: DayPlanRow[] = [];
  let pokryte = od;
  // Dodaje przerwę [od, do) jako wiersz z gotowym tekstem
  const przerwa = (od: number, do_: number) => {
    const minuty = do_ - od;
    const h = Math.floor(minuty / 60);
    const m = minuty % 60;
    wiersze.push({
      type: "gap",
      startMin: od,
      endMin: do_,
      label: `${h > 0 ? `${h} h` : ""}${h > 0 && m > 0 ? " " : ""}${m > 0 ? `${m} min` : ""} wolne`,
      big: minuty >= 180,
    });
  };
  for (const item of plan) {
    if (item.startMin > pokryte) przerwa(pokryte, item.startMin);
    wiersze.push({ type: "item", item });
    pokryte = Math.max(pokryte, item.endMin);
  }
  if (pokryte < koniec) przerwa(pokryte, koniec);
  return wiersze;
}

// „0 bloków”, „1 blok”, „2 bloki”, „5 bloków”, „12 bloków”, „22 bloki”
export function blocksCountLabel(n: number): string {
  if (n === 1) return "1 blok";
  const reszta10 = n % 10;
  const reszta100 = n % 100;
  if (reszta10 >= 2 && reszta10 <= 4 && (reszta100 < 12 || reszta100 > 14)) {
    return `${n} bloki`;
  }
  return `${n} bloków`;
}

// ───────── Northwind: status bloku, podsumowanie zakresu, godziny, „Ostatnio” ─────────

// Śledzone sporty („Twój sport”): klucz `run` | `gym` | nazwa aktywności małymi literami
export type TrackedSports = Record<string, { on: boolean; goal: number | null }>;

// Brak klucza = bieg i siłownia włączone, reszta wyłączona; śmieci z bazy są pomijane
export function trackedWithDefaults(raw: unknown): TrackedSports {
  const wynik: TrackedSports = { run: { on: true, goal: null }, gym: { on: true, goal: null } };
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return wynik;
  for (const [klucz, w] of Object.entries(raw)) {
    if (typeof w !== "object" || w === null) continue;
    const { on, goal } = w as { on?: unknown; goal?: unknown };
    if (typeof on !== "boolean") continue;
    wynik[klucz] = { on, goal: typeof goal === "number" ? goal : null };
  }
  return wynik;
}

export type BlockStatus = "done" | "skipped" | "running" | "planned";

// Status bloku bez kolumny w bazie: przyszły = zaplanowany, trwający = w toku, minął z zadaniami
// i żadnym zrobionym = pominięty, reszta minionych = zrobiony. Blok nie przechodzi przez północ.
export function blockStatus(o: {
  day: IsoDate;
  today: IsoDate;
  startMin: number;
  durationMin: number;
  nowMin: number;
  tasksDone: number;
  tasksTotal: number;
}): BlockStatus {
  if (o.day > o.today) return "planned";
  if (o.day === o.today) {
    if (o.nowMin < o.startMin) return "planned";
    if (o.nowMin < o.startMin + o.durationMin) return "running";
  }
  return o.tasksTotal > 0 && o.tasksDone === 0 ? "skipped" : "done";
}

// Status wiersza „Planu dnia”: blok jak blockStatus; trening wykonany = zrobiony, zaplanowany:
// przed startem zaplanowany, w trakcie w toku, po czasie bez zapisu pominięty
export function planItemStatus(p: PlanItem, today: IsoDate, nowMin: number): BlockStatus {
  if (p.kind === "block") {
    return blockStatus({
      day: today,
      today,
      startMin: p.startMin,
      durationMin: p.endMin - p.startMin,
      nowMin,
      tasksDone: p.tasksDone,
      tasksTotal: p.tasksTotal,
    });
  }
  if (!p.planned) return "done";
  if (nowMin < p.startMin) return "planned";
  return nowMin < p.endMin ? "running" : "skipped";
}

// Wystąpienie bloku z postępem zadań (wejście funkcji ekranu Dziś)
export type DayBlock = {
  day: IsoDate;
  startMin: number;
  durationMin: number;
  tasksDone: number;
  tasksTotal: number;
  title: string;
};

// Wystąpienia bloków z postępem zadań. Zadania wystąpienia są przypięte do ORYGINALNEJ daty
// (ostatnie 10 znaków klucza), a nie do daty po przesunięciu.
export function dayBlocksFrom(occurrences: Occurrence[], tasks: TaskRow[]): DayBlock[] {
  return occurrences.map((o) => {
    const postep = occurrenceProgress(tasks, o.blockId, o.key.slice(-10) as IsoDate);
    return {
      day: o.date,
      startMin: o.startMin,
      durationMin: o.durationMin,
      tasksDone: postep.done,
      tasksTotal: postep.total,
      title: o.title,
    };
  });
}

function statusOf(b: DayBlock, today: IsoDate, nowMin: number): BlockStatus {
  return blockStatus({ ...b, today, nowMin });
}

// Zrobione z 13 = 85%: do mianownika wchodzą bloki, które już się zaczęły
export function blockStats(items: DayBlock[], today: IsoDate, nowMin: number) {
  let done = 0;
  let skipped = 0;
  let running = 0;
  for (const b of items) {
    const s = statusOf(b, today, nowMin);
    if (s === "done") done++;
    else if (s === "skipped") skipped++;
    else if (s === "running") running++;
  }
  const total = done + skipped + running;
  return { done, skipped, running, total, percent: total === 0 ? null : Math.round((done / total) * 100) };
}

export type Kpi = {
  key: string;
  label: string;
  value: string;
  unit: string;
  delta: string;
  tone: "up" | "dn" | "eq";
};

export type RangeSummary = {
  range: { from: IsoDate; to: IsoDate };
  prev: { from: IsoDate; to: IsoDate };
  percent: number | null;
  done: number;
  total: number;
  skipped: number;
  running: number;
  deltaPoints: number | null;
  kpis: Kpi[];
};

const liczba = (n: number, miejsca = 1) =>
  (Math.round(n * 10 ** miejsca) / 10 ** miejsca).toString().replace(".", ",");
const znak = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "");
const hm = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;

function daysInMonth(date: IsoDate): number {
  const [r, m] = date.split("-").map(Number);
  return new Date(Date.UTC(r, m, 0)).getUTCDate();
}

export function monthBounds(date: IsoDate): { from: IsoDate; to: IsoDate } {
  const [r, m] = date.split("-");
  return { from: `${r}-${m}-01` as IsoDate, to: `${r}-${m}-${String(daysInMonth(date)).padStart(2, "0")}` as IsoDate };
}

const wRange = (d: IsoDate, from: IsoDate, to: IsoDate) => d >= from && d <= to;

// Podsumowanie tygodnia albo miesiąca; porównanie z tym samym odcinkiem poprzedniego okresu
export function rangeSummary(input: {
  range: "week" | "month";
  today: IsoDate;
  nowMin: number;
  weekStartDate: IsoDate;
  items: DayBlock[];
  sportItems: SportItem[];
  habits: Habit[];
  checks: Checks;
  sleepLogs: SleepLog[];
  sleepGoalMin: number;
  tracked: TrackedSports;
  kmGoalOn: boolean;
  weeklyKmGoal: number;
  workoutsGoalOn: boolean;
  weeklyWorkoutsGoal: number;
}): RangeSummary {
  const { today, nowMin, tracked } = input;
  let from: IsoDate;
  let to: IsoDate;
  let prevFrom: IsoDate;
  let prevTo: IsoDate;
  if (input.range === "week") {
    from = input.weekStartDate;
    to = addDays(from, 6);
    prevFrom = addDays(from, -7);
    prevTo = addDays(to, -7);
  } else {
    ({ from, to } = monthBounds(today));
    const poprz = monthBounds(addDays(from, -1));
    prevFrom = poprz.from;
    prevTo = poprz.to;
  }
  // Ile dni minęło (od 0): koniec odcinka do porównania
  const uplynelo = daysBetween(from, today);
  const elapsedEnd = today < to ? today : to;
  const prevElapsedEnd = minDate(addDays(prevFrom, uplynelo), prevTo);

  const cur = blockStats(input.items.filter((b) => wRange(b.day, from, to)), today, nowMin);
  const prevS = blockStats(
    input.items.filter((b) => wRange(b.day, prevFrom, prevElapsedEnd)),
    prevElapsedEnd,
    nowMin,
  );
  const deltaPoints = cur.percent !== null && prevS.percent !== null ? cur.percent - prevS.percent : null;

  // Skala celów tygodniowych na długość zakresu
  const dni = daysBetween(from, to) + 1;
  const skala = dni / 7;
  const eq = input.range === "week" ? `jak ${DNI_SKROT[weekdayOf(from)]}–${DNI_SKROT[weekdayOf(today)]}` : "bez zmian";
  const ton = (n: number): Kpi["tone"] => (n > 0 ? "up" : n < 0 ? "dn" : "eq");

  const zrobione = (od: IsoDate, doo: IsoDate) =>
    input.sportItems.filter((i) => !i.planned && wRange(i.date, od, doo));
  const czyŚledzony = (i: SportItem) =>
    i.kind === "other" ? tracked[i.title.toLowerCase()]?.on === true : tracked[i.kind]?.on === true;
  const kpis: Kpi[] = [];

  const sesje = (od: IsoDate, doo: IsoDate) =>
    zrobione(od, doo).filter((i) => i.kind !== "run" && czyŚledzony(i)).length;
  const bezBiegu = Object.entries(tracked).filter(([k, v]) => v.on && k !== "run" && k !== "gym");

  if (tracked.gym?.on) {
    const v = sesje(from, elapsedEnd);
    const d = v - sesje(prevFrom, prevElapsedEnd);
    const cel = input.workoutsGoalOn
      ? Math.round(input.weeklyWorkoutsGoal * skala)
      : input.sportItems.filter((i) => i.kind !== "run" && wRange(i.date, from, to) && czyŚledzony(i)).length;
    kpis.push({ key: "workouts", label: "Treningi", value: String(v), unit: `/ ${cel}`, delta: d === 0 ? eq : `${znak(d)}${Math.abs(d)}`, tone: ton(d) });
  } else {
    for (const [klucz, w] of bezBiegu) {
      const ile = (od: IsoDate, doo: IsoDate) =>
        zrobione(od, doo).filter((i) => i.kind === "other" && i.title.toLowerCase() === klucz).length;
      const v = ile(from, elapsedEnd);
      const d = v - ile(prevFrom, prevElapsedEnd);
      const cel = w.goal !== null ? Math.round(w.goal * skala) : v;
      kpis.push({ key: `sport:${klucz}`, label: klucz.charAt(0).toUpperCase() + klucz.slice(1), value: String(v), unit: `/ ${cel} sesje`, delta: d === 0 ? eq : `${znak(d)}${Math.abs(d)}`, tone: ton(d) });
    }
  }

  if (tracked.run?.on) {
    const km = (od: IsoDate, doo: IsoDate) =>
      zrobione(od, doo)
        .filter((i) => i.kind === "run" && i.distanceKm !== null && i.durationS !== null)
        .reduce((s, i) => s + (i.distanceKm ?? 0), 0);
    const v = km(from, elapsedEnd);
    const d = v - km(prevFrom, prevElapsedEnd);
    const cel = input.kmGoalOn ? Math.round(input.weeklyKmGoal * skala) : null;
    kpis.push({
      key: "run",
      label: "Bieg",
      value: liczba(v),
      unit: cel === null ? "km" : `/ ${cel} km`,
      delta: Math.abs(d) < 0.05 ? eq : `${znak(d)}${liczba(Math.abs(d))} km`,
      tone: ton(Math.abs(d) < 0.05 ? 0 : d),
    });
  }

  const nawyki = (od: IsoDate, doo: IsoDate, jakoDzis: IsoDate) => {
    let suma = 0;
    let dniZPlanem = 0;
    for (let x = od; x <= doo; x = addDays(x, 1)) {
      const s = dayStats(input.habits, input.checks, x, jakoDzis);
      if (s.percent === null) continue;
      suma += s.done / s.planned;
      dniZPlanem++;
    }
    return dniZPlanem === 0 ? null : (suma / dniZPlanem) * 100;
  };
  const nCur = nawyki(from, elapsedEnd, today);
  const nPrev = nawyki(prevFrom, prevElapsedEnd, prevElapsedEnd);
  const nd = nCur !== null && nPrev !== null ? Math.round(nCur) - Math.round(nPrev) : 0;
  kpis.push({
    key: "habits",
    label: "Nawyki",
    value: nCur === null ? "—" : String(Math.round(nCur)),
    unit: "% dni",
    delta: nd === 0 ? eq : `${znak(nd)}${Math.abs(nd)} pkt`,
    tone: ton(nd),
  });

  const sen = (od: IsoDate, doo: IsoDate) => {
    const noce = new Set<IsoDate>();
    let suma = 0;
    for (const l of input.sleepLogs) {
      if (!wRange(l.date, od, doo) || noce.has(l.date)) continue;
      const m = sleepMinutes(l.sleptAt, l.wokeAt);
      if (m === null) continue;
      noce.add(l.date);
      suma += m;
    }
    return noce.size === 0 ? null : Math.round(suma / noce.size);
  };
  const sCur = sen(from, elapsedEnd);
  const sPrev = sen(prevFrom, prevElapsedEnd);
  const sd = sCur !== null && sPrev !== null ? sCur - sPrev : 0;
  kpis.push({
    key: "sleep",
    label: "Sen",
    value: sCur === null ? "—" : hm(sCur),
    unit: `śr. / ${hm(input.sleepGoalMin)}`,
    delta: sd === 0 ? eq : `${znak(sd)}${Math.abs(sd)} min`,
    tone: ton(sd),
  });

  return {
    range: { from, to },
    prev: { from: prevFrom, to: prevTo },
    percent: cur.percent,
    done: cur.done,
    total: cur.total,
    skipped: cur.skipped,
    running: cur.running,
    deltaPoints,
    kpis,
  };
}

function daysBetween(a: IsoDate, b: IsoDate): number {
  const ms = (s: IsoDate) => {
    const [r, m, d] = s.split("-").map(Number);
    return Date.UTC(r, m - 1, d);
  };
  return Math.round((ms(b) - ms(a)) / 86_400_000);
}

const minDate = (a: IsoDate, b: IsoDate) => (a < b ? a : b);

export type Bucket = { doneH: number; plannedH: number; skipped: boolean };
export type DayHours = {
  day: IsoDate;
  morning: Bucket;
  afternoon: Bucket;
  evening: Bucket;
  state: "done" | "today" | "plan";
};

// Godziny w blokach tygodnia w porach dnia (rano < 12:00, popołudnie do 18:00, wieczór od 18:00;
// blok liczy się do pory swojego startu). Zrobione i w toku to doneH, zaplanowane plannedH.
export function hoursByPeriod(input: {
  weekStartDate: IsoDate;
  today: IsoDate;
  nowMin: number;
  items: DayBlock[];
}): { days: DayHours[]; averageH: number } {
  const dniTygodnia = Array.from({ length: 7 }, (_, i) => addDays(input.weekStartDate, i));
  const pusty = (): Bucket => ({ doneH: 0, plannedH: 0, skipped: false });
  const days: DayHours[] = dniTygodnia.map((day) => ({
    day,
    morning: pusty(),
    afternoon: pusty(),
    evening: pusty(),
    state: day < input.today ? "done" : day === input.today ? "today" : "plan",
  }));
  let razem = 0;
  for (const b of input.items) {
    const dzien = days.find((x) => x.day === b.day);
    if (!dzien) continue;
    const pora = b.startMin < 720 ? dzien.morning : b.startMin < 1080 ? dzien.afternoon : dzien.evening;
    const h = b.durationMin / 60;
    razem += h;
    const s = statusOf(b, input.today, input.nowMin);
    if (s === "planned") pora.plannedH += h;
    else pora.doneH += h;
    if (s === "skipped") pora.skipped = true;
  }
  return { days, averageH: Math.round((razem / 21) * 10) / 10 };
}

export type FeedItem = {
  key: string;
  kind: "block" | "gym" | "run" | "activity" | "sleep";
  status: BlockStatus | null;
  title: string;
  detail: string;
  when: string;
};

function ago(min: number): string {
  if (min < 60) return `${Math.max(min, 1)} min`;
  if (min < 1440) return `${Math.floor(min / 60)} h`;
  return `${Math.floor(min / 1440)} d`;
}

// Ostatnio: zakończone i trwające bloki, wykonane treningi i sny z ostatnich 7 dni, najnowsze najpierw
export function recentFeed(input: {
  today: IsoDate;
  nowMin: number;
  limit: number;
  items: DayBlock[];
  sportItems: SportItem[];
  sleepLogs: SleepLog[];
}): FeedItem[] {
  const { today, nowMin } = input;
  // Minuty od północy dnia `today`, ujemne dla przeszłości
  const abs = (day: IsoDate, min: number) => daysBetween(today, day) * 1440 + min;
  const od = addDays(today, -7);
  const wpisy: { at: number; item: FeedItem }[] = [];

  for (const b of input.items) {
    if (b.day < od) continue;
    const s = statusOf(b, today, nowMin);
    if (s === "planned") continue;
    const koniec = abs(b.day, b.startMin + b.durationMin);
    const at = s === "running" ? abs(today, nowMin) : koniec;
    const detail =
      s === "running"
        ? "W toku"
        : s === "skipped"
          ? "Pominięty"
          : b.tasksTotal > 0
            ? `${b.tasksDone} z ${b.tasksTotal} zadań`
            : "Zakończony";
    wpisy.push({
      at,
      item: {
        key: `b:${b.day}:${b.startMin}:${b.title}`,
        kind: "block",
        status: s,
        title: b.title,
        detail,
        when: s === "running" ? "teraz" : ago(abs(today, nowMin) - koniec),
      },
    });
  }

  for (const i of input.sportItems) {
    if (i.planned || i.date < od || i.date > today) continue;
    const koniec = abs(i.date, i.startMin + i.durationMin);
    if (koniec > abs(today, nowMin)) continue;
    const kind = i.kind === "other" ? "activity" : i.kind;
    const detail =
      i.kind === "run" && i.distanceKm !== null
        ? `${liczba(i.distanceKm)} km${i.durationS ? `, tempo ${formatPaceLabel(i.distanceKm, i.durationS)} /km` : ""}`
        : i.kind === "gym"
          ? "Trening na siłowni"
          : "Zapisany trening";
    wpisy.push({
      at: koniec,
      item: { key: i.key, kind, status: null, title: i.title, detail, when: ago(abs(today, nowMin) - koniec) },
    });
  }

  for (const l of input.sleepLogs) {
    if (l.date < od || l.date > today) continue;
    const m = sleepMinutes(l.sleptAt, l.wokeAt);
    if (m === null) continue;
    const [h, mm] = l.wokeAt.split(":").map(Number);
    const at = abs(l.date, h * 60 + mm);
    if (at > abs(today, nowMin)) continue;
    wpisy.push({
      at,
      item: {
        key: `z:${l.date}`,
        kind: "sleep",
        status: null,
        title: `Sen ${hm(m)}`,
        detail: `Zaśnięcie ${l.sleptAt} · pobudka ${l.wokeAt}`,
        when: ago(abs(today, nowMin) - at),
      },
    });
  }

  return wpisy
    .sort((a, b) => b.at - a.at)
    .slice(0, input.limit)
    .map((w) => w.item);
}

function formatPaceLabel(km: number, s: number): string {
  const r = Math.round(s / km);
  return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, "0")}`;
}
