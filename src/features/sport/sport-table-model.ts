// Historia treningów (CMSport „05 Treningi”): filtr tabeli, kolumna „Tydzień” kalendarza i podtytuł ekranu — czyste funkcje.
import { MIESIACE, type IsoDate } from "@/components/controls/calendar-math";
import { addDays, isoWeekNumber } from "@/features/calendar/view-range";
import { formatKm, formatVolume, plPlural, sessionVolume, sportStatus, type SportClock, type SportItem, type SportStatus } from "./model";
import { stats, wZakresie, type Dane } from "./overview-model";
import { jestWlasny } from "./week-model";

export type HistoryFilter = {
  // „own:<nazwa>”: jeden własny sport, gdy w ustawieniach nie ma biegu ani siłowni
  tab: "all" | "run" | "gym" | "other" | `own:${string}`;
  // Stany do pokazania (puste = wszystkie)
  statuses: SportStatus[];
  minEffort: 0 | 5 | 7 | 9;
  onlyRecords: boolean;
  onlyNotes: boolean;
  query: string;
  sort: { by: "date" | "distance" | "duration" | "effort" | "title"; dir: 1 | -1 };
};

export const BEZ_FILTRA: HistoryFilter = {
  tab: "all",
  statuses: [],
  minEffort: 0,
  onlyRecords: false,
  onlyNotes: false,
  query: "",
  sort: { by: "date", dir: -1 },
};

// Małe litery bez ogonków (ł nie rozkłada się w NFD)
export const prosty = (t: string) =>
  t.toLowerCase().replaceAll("ł", "l").normalize("NFD").replace(/[̀-ͯ]/g, "");

// Zakładka i szukanie w nazwie albo notatce: wspólne dla tabeli i kalendarza
export function matchesTabAndQuery(i: SportItem, f: Pick<HistoryFilter, "tab" | "query">): boolean {
  const q = prosty(f.query.trim());
  return (f.tab === "all" || (f.tab.startsWith("own:") ? jestWlasny(i, f.tab.slice(4)) : i.kind === f.tab)) && (!q || prosty(i.title).includes(q) || prosty(i.note ?? "").includes(q));
}

// Wiersze tabeli: jeden miesiąc, a przy szukaniu cała historia; bez zaplanowanych
export function historyRows(items: SportItem[], f: HistoryFilter, month: string, recordKeys: Set<string>, c: SportClock): SportItem[] {
  const wszedzie = f.query.trim() !== "";
  const lista = items.filter((i) => {
    if (!wszedzie && i.date.slice(0, 7) !== month) return false;
    const s = sportStatus(i, c);
    if (s === "planned" || !matchesTabAndQuery(i, f)) return false;
    // „Zrobione” obejmuje trwające
    if (f.statuses.length > 0 && !f.statuses.includes(s) && !(s === "live" && f.statuses.includes("done"))) return false;
    if (f.minEffort > 0 && (i.difficulty ?? 0) < f.minEffort) return false;
    if (f.onlyRecords && !recordKeys.has(i.key)) return false;
    return !f.onlyNotes || Boolean(i.note?.trim());
  });

  // Wartość do porównania; null (brak danych) zawsze na końcu
  const wartosc = (i: SportItem): number | string | null => {
    switch (f.sort.by) {
      case "title":
        return i.title;
      case "distance":
        return i.distanceKm;
      case "duration":
        return i.planned ? null : (i.durationS ?? i.durationMin * 60);
      case "effort":
        return i.difficulty;
      default:
        return null;
    }
  };
  const poDacie = (a: SportItem, b: SportItem) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.startMin - b.startMin);
  return lista.sort((a, b) => {
    if (f.sort.by === "date") return poDacie(a, b) * f.sort.dir;
    const x = wartosc(a);
    const y = wartosc(b);
    if (x === null || y === null) return x === y ? poDacie(b, a) : x === null ? 1 : -1;
    const roznica = typeof x === "string" ? x.localeCompare(String(y), "pl") : x - Number(y);
    return roznica * f.sort.dir || poDacie(b, a);
  });
}

// Ile grup filtrów jest włączonych (liczba na przycisku „Filtry”)
export const activeFilterCount = (f: HistoryFilter) =>
  [f.statuses.length > 0, f.minEffort > 0, f.onlyRecords, f.onlyNotes].filter(Boolean).length;

// Siłownia: „13 serii” (bez zapisanych serii liczba z szablonu) i „4 322,5 kg” zrobionego treningu
export function gymResult(i: SportItem, dane: Dane): { sets: string | null; volume: string | null } {
  const serie = dane.setsHistory.find((s) => s.sessionId === i.sessionId)?.sets ?? [];
  const ile = serie.length || (dane.templates.find((t) => t.id === i.templateId)?.items.reduce((a, p) => a + p.sets_count, 0) ?? 0);
  const zMasaCiala = new Set(dane.exercises.filter((e) => e.bodyweight).map((e) => e.id));
  return {
    sets: ile > 0 ? plPlural(ile, "seria", "serie", "serii") : null,
    volume: !i.planned && serie.length > 0 ? `${formatVolume(sessionVolume(serie, zMasaCiala, dane.profile.weightKg))} kg` : null,
  };
}

// Kolumna „Tydzień” kalendarza: km biegu z dni tego miesiąca (a przy „Twoim sporcie” liczba sesji śledzonych sportów: `own`, z celem pierwszego);
// pasek (w % celu) tylko przy włączonym celu i nie w przyszłości
export function calendarWeek(items: SportItem[], from: IsoDate, month: string, goalKm: number | null, c: SportClock, own?: { names: string[]; goal: number | null }) {
  const wpisy = wZakresie(items, from, addDays(from, 6)).filter((i) => i.date.slice(0, 7) === month && (!own || jestWlasny(i, own.names)));
  const zrobione = wpisy.filter((i) => sportStatus(i, c) === "done");
  const plan = wpisy.filter((i) => ["planned", "live", "toConfirm"].includes(sportStatus(i, c)));
  const km = (lista: SportItem[]) => lista.reduce((a, i) => a + (i.kind === "run" ? (i.distanceKm ?? 0) : 0), 0);
  // Pasek porównuje z celem tylko pierwszy sport (jego cel); „N ses.” i opis liczą wszystkie śledzone
  const ile = (lista: SportItem[]) => (own ? lista.filter((i) => jestWlasny(i, own.names[0])).length : km(lista));
  const cel = own ? own.goal : goalKm;
  const state = from > c.today ? "future" : addDays(from, 6) < c.today ? "past" : "current";
  const n = zrobione.length;
  const m = plan.length;
  const done = cel ? Math.min(100, (ile(zrobione) / cel) * 100) : 0;
  return {
    // Numer ISO ze środka tygodnia (tydzień od niedzieli zaczyna się w poprzednim)
    label: `tydz. ${isoWeekNumber(addDays(from, 3))}`,
    state,
    value: state === "future" && n + m === 0 ? "—" : own ? `${n} ses.` : `${formatKm(km(zrobione))} km`,
    bar: cel && state !== "future" ? { done, planned: Math.min(100 - done, (ile(plan) / cel) * 100) } : null,
    caption:
      n && m
        ? `${n} zrob. · ${m} w planie`
        : n
          ? plPlural(n, "trening", "treningi", "treningów")
          : m
            ? `${m} w planie`
            : state === "future"
              ? "nic w planie"
              : "bez treningów",
  };
}

// „Listopad: 42,4 km biegu · 4 treningi na siłowni · 2 inne sporty · 3 rekordy”
export function sportSubline(items: SportItem[], today: IsoDate, recordCount: number): string {
  const od = `${today.slice(0, 7)}-01`;
  const s = stats(wZakresie(items, od, `${today.slice(0, 7)}-31`));
  const miesiac = MIESIACE[Number(today.slice(5, 7)) - 1];
  return [
    `${miesiac.charAt(0).toUpperCase()}${miesiac.slice(1)}: ${formatKm(s.km)} km biegu`,
    plPlural(s.gym, "trening na siłowni", "treningi na siłowni", "treningów na siłowni"),
    ...(s.other ? [plPlural(s.other, "inny sport", "inne sporty", "innych sportów")] : []),
    ...(recordCount ? [plPlural(recordCount, "rekord", "rekordy", "rekordów")] : []),
  ].join(" · ");
}
