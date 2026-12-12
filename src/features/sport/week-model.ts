// Główny ekran Sportu: cele i plan tygodnia, luka do celu, dni do przeniesienia — czyste funkcje.
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { TrackedSports } from "@/features/today/model";
import type { SportProfile } from "./load-sport";
import { plPlural, sportStatus, type IsoDate, type SportClock, type SportItem, type SportStatus } from "./model";
import { weekStartOf } from "./overview-model";

export type WeekGoal = { key: "km" | "workouts" | "own"; label: string; done: number; planned: number; goal: number; missing: number };
// Zaplanowany bieg z zapisanym dystansem (tylko taki da się wydłużyć)
export type ExtendableRun = SportItem & { sessionId: string };
export type WeekGap = {
  text: string;
  action: { kind: "extend"; item: ExtendableRun; toKm: number } | { kind: "plan"; what: "run" | "gym" | "other"; label: string };
};

export const DNI = ["", "pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];
// Najdalszy miesiąc historii i kalendarza, licząc od bieżącego
export const MIESIACE_W_PRZOD = 24;
// 1 -> "1", 14.5 -> "14,5" (jak w makiecie, bez zer po przecinku)
export const liczba = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");
// 2026-11-17 -> „wt. 17.11”
export const dataKrotko = (d: IsoDate) => `${DNI[weekdayOf(d)]} ${Number(d.slice(8, 10))}.${d.slice(5, 7)}`;
const wPlanie = (s: SportStatus) => s === "planned" || s === "live" || s === "toConfirm";

const wielka = (k: string) => k.charAt(0).toUpperCase() + k.slice(1);

// „Twój sport”: gdy bieg i siłownia są wyłączone, pierwszy włączony inny sport (nazwa z wielkiej litery) z celem
export function ownSport(tracked: TrackedSports | undefined): { name: string; goal: number | null } | null {
  if (!tracked || tracked.run?.on || tracked.gym?.on) return null;
  const klucz = Object.keys(tracked).find((k) => k !== "run" && k !== "gym" && tracked[k].on);
  if (klucz === undefined) return null;
  return { name: wielka(klucz), goal: tracked[klucz].goal };
}

// Wszystkie włączone inne sporty (gdy bieg i siłownia są wyłączone), w kolejności z ustawień; pierwszy to ownSport
export function ownSports(tracked: TrackedSports | undefined): string[] {
  if (!tracked || tracked.run?.on || tracked.gym?.on) return [];
  return Object.keys(tracked).filter((k) => k !== "run" && k !== "gym" && tracked[k].on).map(wielka);
}

// Czy wpis jest własnym sportem: innym sportem o jednej z podanych nazw (bez wielkości liter)
export const jestWlasny = (i: SportItem, nazwy: string | string[] | null | undefined) =>
  i.kind === "other" && [nazwy ?? []].flat().some((n) => n.toLowerCase() === i.title.toLowerCase());

export function weekModel(items: SportItem[], p: SportProfile, c: SportClock) {
  const from = weekStartOf(c.today, p.weekStart);
  const to = addDays(from, 6);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(from, i);
    const dzien = items
      .filter((x) => x.date === date)
      .sort((a, b) => a.startMin - b.startMin)
      .map((item) => ({ item, status: sportStatus(item, c) }));
    return { date, items: dzien };
  });
  const wszystkie = days.flatMap((d) => d.items);

  // Zrobione i w planie (zaplanowane, trwa, do potwierdzenia); niezrobione nie liczą się nigdzie
  const licz = (lista: typeof wszystkie, wartosc: (x: SportItem) => number) => {
    const suma = (st: (s: SportStatus) => boolean) => lista.filter((x) => st(x.status)).reduce((a, x) => a + wartosc(x.item), 0);
    return { done: Math.round(suma((s) => s === "done") * 10) / 10, planned: Math.round(suma(wPlanie) * 10) / 10 };
  };
  const cel = (key: WeekGoal["key"], label: string, goal: number, lista: typeof wszystkie, wartosc: (x: SportItem) => number): WeekGoal => {
    const { done, planned } = licz(lista, wartosc);
    return { key, label, done, planned, goal, missing: Math.max(0, Math.round((goal - done - planned) * 10) / 10) };
  };

  const wlasny = ownSport(p.tracked);
  const goals: WeekGoal[] = [];
  if (wlasny) {
    if (wlasny.goal !== null && wlasny.goal > 0) {
      const jego = wszystkie.filter((x) => jestWlasny(x.item, wlasny.name));
      goals.push(cel("own", wlasny.name, wlasny.goal, jego, () => 1));
    }
  } else {
    if (p.kmGoalOn && p.weeklyKmGoal > 0) goals.push(cel("km", "Bieg", p.weeklyKmGoal, wszystkie.filter((x) => x.item.kind === "run"), (i) => i.distanceKm ?? 0));
    if (p.workoutsGoalOn && p.weeklyWorkoutsGoal > 0) goals.push(cel("workouts", "Treningi", p.weeklyWorkoutsGoal, wszystkie, () => 1));
  }

  // Tytuł: ile zostało do celu (bez planu, liczy się tylko zrobione)
  let title = "";
  if (goals.length > 0) {
    const zostalo: string[] = [];
    let sesje = 0;
    for (const g of goals) {
      const brak = Math.max(0, Math.round((g.goal - g.done) * 10) / 10);
      if (brak <= 0) continue;
      if (g.key === "km") zostalo.push(`${liczba(brak)} km`);
      else if (g.key === "workouts") zostalo.push(plPlural(brak, "trening", "treningi", "treningów"));
      else sesje = brak;
    }
    if (sesje > 0) title = `${sesje === 1 ? "Została" : sesje < 5 ? "Zostały" : "Zostało"} ${plPlural(sesje, "sesja", "sesje", "sesji")} do celu`;
    else if (zostalo.length > 0) title = `Zostało ${zostalo.join(" i ")}`;
    else title = "Cel tygodnia osiągnięty";
  }

  // Luka: pierwszy cel, któremu plan nie wystarcza
  let gap: WeekGap | null = null;
  const dziura = goals.find((g) => g.missing > 0);
  if (dziura?.key === "km") {
    // Wydłużamy ostatni zaplanowany bieg tygodnia z zapisanym dystansem; bez niego plan biegu
    const ostatni = wszystkie.flatMap((x) =>
      x.status === "planned" && x.item.kind === "run" && x.item.sessionId !== null && x.item.distanceKm !== null ? [{ ...x, item: { ...x.item, sessionId: x.item.sessionId } }] : [],
    ).pop();
    if (ostatni) {
      const doKm = Math.round((ostatni.item.distanceKm! + dziura.missing) * 10) / 10;
      gap = {
        text: `Do celu brakuje ${liczba(dziura.missing)} km. Wydłuż „${ostatni.item.title}” w ${DNI[weekdayOf(ostatni.item.date)].replace(".", "")} do ${liczba(doKm)} km.`,
        action: { kind: "extend", item: ostatni.item, toKm: doKm },
      };
    } else {
      gap = { text: `Do celu brakuje ${liczba(dziura.missing)} km.`, action: { kind: "plan", what: "run", label: "Zaplanuj bieg" } };
    }
  } else if (dziura?.key === "workouts") {
    const co = p.tracked?.gym?.on === false && p.tracked?.run?.on !== false ? "run" : "gym";
    gap = {
      text: `Do celu brakuje ${plPlural(dziura.missing, "treningu", "treningów", "treningów")}.`,
      action: { kind: "plan", what: co, label: co === "run" ? "Zaplanuj bieg" : "Zaplanuj trening" },
    };
  } else if (dziura) {
    gap = { text: dziura.goal === 2 && dziura.missing === 1 ? "Do celu brakuje 1 sesji — na drugą nie ma jeszcze terminu." : `Do celu brakuje ${dziura.missing} sesji — ${dziura.missing === 1 ? "nie ma" : "nie mają"} jeszcze terminu.`, action: { kind: "plan", what: "other", label: "Zaplanuj sesję" } };
  }

  const nastepny = wszystkie.find((x) => x.status === "planned" && x.item.date >= c.today);
  const trwa = wszystkie.find((x) => x.status === "live");
  let next = "Do końca tygodnia nic więcej w planie.";
  if (nastepny) {
    const dni = Math.round((Date.parse(nastepny.item.date) - Date.parse(c.today)) / 86400000);
    const kiedy = dni === 0 ? "dziś" : dni === 1 ? "jutro" : `za ${dni} dni`;
    next = `Następny: ${nastepny.item.title} · ${dataKrotko(nastepny.item.date)} · ${kiedy}${trwa ? ` · teraz trwa ${trwa.item.title}` : ""}`;
  }

  return { from, to, goals, days, title, next, gap, covered: goals.length > 0 && gap === null };
}

// 6 dni od jutra, bez dnia samego treningu; wolny = bez innego treningu (niezrobiony nie zajmuje dnia)
export function moveDays(items: SportItem[], item: SportItem, c: SportClock): { date: IsoDate; free: boolean }[] {
  return Array.from({ length: 7 }, (_, i) => addDays(c.today, i + 1))
    .filter((date) => date !== item.date)
    .slice(0, 6)
    .map((date) => ({ date, free: !items.some((x) => x.date === date && x.key !== item.key && sportStatus(x, c) !== "missed") }));
}
