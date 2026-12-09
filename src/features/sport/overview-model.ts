// Liczenie przeglądu Sportu (S2Sport): okresy Tydzień/Miesiąc/Rok, słupki, statystyki i rekordy.
import type { IsoDate } from "@/components/controls/calendar-math";
import { MIESIACE } from "@/components/controls/calendar-math";
import { addDays, isoWeekNumber, weekdayOf } from "@/features/calendar/view-range";
import type { BadgeTone } from "@/components/controls";
import type { SessionSets, SportProfile, TemplateWithItems } from "./load-sport";
import { epley1rm, formatDuration, formatKm, formatPace, formatVolume, plPlural, sessionVolume, type ExerciseRow, type SportItem } from "./model";

export type Okres = "tydzien" | "miesiac" | "rok";
export type Filtr = "all" | "run" | "gym" | "other";
type WeekStart = "mon" | "sun";

export function weekStartOf(date: IsoDate, weekStart: WeekStart): IsoDate {
  const dzien = weekdayOf(date);
  return addDays(date, -(weekStart === "mon" ? dzien - 1 : dzien % 7));
}

const dwie = (n: number) => String(n).padStart(2, "0");
const ostatniDzien = (rok: number, miesiac: number) => `${rok}-${dwie(miesiac)}-${dwie(new Date(Date.UTC(rok, miesiac, 0)).getUTCDate())}`;
const krotko = (d: IsoDate) => `${Number(d.slice(8, 10))}.${d.slice(5, 7)}`;

// Przesunięcie kotwicy o n okresów (miesiąc i rok od 1. dnia, żeby nie przeskoczyć krótkiego miesiąca)
export function shiftPeriod(okres: Okres, anchor: IsoDate, n: number): IsoDate {
  if (okres === "tydzien") return addDays(anchor, 7 * n);
  const [r, m] = anchor.split("-").map(Number);
  const d = new Date(Date.UTC(r, m - 1 + (okres === "miesiac" ? n : 12 * n), 1));
  return `${d.getUTCFullYear()}-${dwie(d.getUTCMonth() + 1)}-01`;
}

export type Zakres = { from: IsoDate; to: IsoDate; title: string; bins: { from: IsoDate; to: IsoDate; label: string }[] };

export function periodRange(okres: Okres, anchor: IsoDate, weekStart: WeekStart): Zakres {
  const [r, m] = anchor.split("-").map(Number);
  if (okres === "tydzien") {
    const from = weekStartOf(anchor, weekStart);
    const nazwy = ["", "pon", "wt", "śr", "czw", "pt", "sob", "nd"];
    return {
      from,
      to: addDays(from, 6),
      title: `${krotko(from)}–${krotko(addDays(from, 6))}`,
      bins: Array.from({ length: 7 }, (_, i) => {
        const d = addDays(from, i);
        return { from: d, to: d, label: nazwy[weekdayOf(d)] };
      }),
    };
  }
  if (okres === "miesiac") {
    const from = `${r}-${dwie(m)}-01`;
    const to = ostatniDzien(r, m);
    const bins = [];
    for (let t = weekStartOf(from, weekStart); t <= to; t = addDays(t, 7)) {
      // Tydzień na brzegu miesiąca liczy tylko dni tego miesiąca
      bins.push({
        from: t < from ? from : t,
        to: addDays(t, 6) > to ? to : addDays(t, 6),
        label: `tydz. ${isoWeekNumber(addDays(t, 3))}`,
      });
    }
    return { from, to, title: `${MIESIACE[m - 1].charAt(0).toUpperCase()}${MIESIACE[m - 1].slice(1)} ${r}`, bins };
  }
  return {
    from: `${r}-01-01`,
    to: `${r}-12-31`,
    title: String(r),
    bins: Array.from({ length: 12 }, (_, i) => ({
      from: `${r}-${dwie(i + 1)}-01`,
      to: ostatniDzien(r, i + 1),
      label: MIESIACE[i].slice(0, 3),
    })),
  };
}

export const wZakresie = (items: SportItem[], from: IsoDate, to: IsoDate) => items.filter((i) => i.date >= from && i.date <= to);

export function stats(items: SportItem[]) {
  const wykonane = items.filter((i) => !i.planned);
  const biegi = wykonane.filter((i) => i.kind === "run");
  // Tempo tylko z biegów z dystansem i czasem naraz
  const pelne = biegi.filter((i) => i.distanceKm !== null && i.durationS !== null);
  const km = pelne.reduce((s, i) => s + i.distanceKm!, 0);
  const sekundy = pelne.reduce((s, i) => s + i.durationS!, 0);
  return {
    km,
    runs: biegi.length,
    gym: wykonane.filter((i) => i.kind === "gym").length,
    other: wykonane.filter((i) => i.kind === "other").length,
    paceS: km > 0 ? sekundy / km : null,
    // Czas wszystkich wykonanych: zapisany czas albo długość wpisu
    totalS: wykonane.reduce((s, i) => s + (i.durationS ?? i.durationMin * 60), 0),
  };
}

// Wartość słupka: dla „Wszystko” i „Bieg” kilometry biegu, dla pozostałych liczba treningów
export function metric(items: SportItem[], filtr: Filtr, planned = false): number {
  const lista = items.filter((i) => i.planned === planned && (filtr === "all" || i.kind === filtr));
  if (filtr === "gym" || filtr === "other") return lista.length;
  return lista.reduce((s, i) => s + (i.kind === "run" ? (i.distanceKm ?? 0) : 0), 0);
}

// itemKey: aktywność, w której padł rekord (plakietka „rekord” i klik w rekord)
export type Rekord = { key: string; label: string; value: string; date: IsoDate; kind: "run" | "gym" | "other"; itemKey?: string };

// Dymek słupka: biegi i kilometry, siłownia i inne aktywności; przyszłość pokazuje plan
export function barInfo(items: SportItem[], filtr: Filtr, today: IsoDate, trwa: boolean): string {
  const lista = filtr === "all" ? items : items.filter((i) => i.kind === filtr);
  const zrobione = lista.filter((i) => !i.planned);
  const s = stats(zrobione);
  const czesci: string[] = [];
  if (s.runs > 0) czesci.push(`${plPlural(s.runs, "bieg", "biegi", "biegów")} · ${s.km.toLocaleString("pl-PL", { maximumFractionDigits: 1 })} km`);
  if (s.gym > 0) czesci.push(plPlural(s.gym, "trening siłowy", "treningi siłowe", "treningów siłowych"));
  for (const i of zrobione.filter((x) => x.kind === "other")) czesci.push(i.title.toLowerCase());
  const plan = lista.filter((i) => i.planned && i.date >= today);
  if (plan.length > 0) {
    czesci.push(`plan: ${plan.map((i) => (i.kind === "run" && i.distanceKm !== null ? `${i.title} ${i.distanceKm.toLocaleString("pl-PL")} km` : i.title)).join(", ")}`);
  }
  if (czesci.length === 0) return "—";
  return `${czesci.join(" · ")}${trwa && zrobione.length > 0 ? " (trwa)" : ""}`;
}

// Rekordy biegowe i aktywności z dystansem (1RM ćwiczeń dokłada widok z historii serii)
export function runRecords(items: SportItem[], formatTime: (s: number) => string): Rekord[] {
  const zrobione = items.filter((i) => !i.planned && i.distanceKm !== null);
  const biegi = zrobione.filter((i) => i.kind === "run");
  const wynik: Rekord[] = [];
  for (const [cel, od, doKm] of [[5, 4.9, 5.2], [10, 9.8, 10.4]] as const) {
    const pasujace = biegi.filter((i) => i.distanceKm! >= od && i.distanceKm! <= doKm && i.durationS !== null);
    const naj = pasujace.sort((a, b) => a.durationS! - b.durationS!)[0];
    if (naj) wynik.push({ key: `km${cel}`, label: `${cel} km`, value: formatTime(naj.durationS!), date: naj.date, kind: "run", itemKey: naj.key });
  }
  const km = (d: number) => `${d.toLocaleString("pl-PL", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
  const najdluzszy = [...biegi].sort((a, b) => b.distanceKm! - a.distanceKm!)[0];
  if (najdluzszy) wynik.push({ key: "long", label: "Najdłuższy bieg", value: km(najdluzszy.distanceKm!), date: najdluzszy.date, kind: "run", itemKey: najdluzszy.key });
  const inne = new Map<string, SportItem>();
  for (const i of zrobione.filter((x) => x.kind === "other")) {
    if (i.distanceKm! > (inne.get(i.title)?.distanceKm ?? 0)) inne.set(i.title, i);
  }
  for (const [nazwa, i] of inne) {
    wynik.push({ key: `o:${nazwa}`, label: `${nazwa} · najdłuższa trasa`, value: km(i.distanceKm!), date: i.date, kind: "other", itemKey: i.key });
  }
  return wynik;
}

const liczba = (n: number) => n.toLocaleString("pl-PL", { maximumFractionDigits: 1 });
const godzina = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

// Dane potrzebne do liczenia szczegółów, rekordów i podsumowania okresu (web i telefon)
export type Dane = { exercises: ExerciseRow[]; setsHistory: SessionSets[]; templates: TemplateWithItems[]; profile: SportProfile };

// Pola, ćwiczenia i napis głównego przycisku rozwiniętej aktywności
export function activityDetails(i: SportItem, dane: Dane): { pola: [string, string][]; cwiczenia: { n: string; v: string }[]; akcja: string } {
  const { exercises, setsHistory, templates, profile } = dane;
  const nazwy = new Map(exercises.map((e) => [e.id, e.name]));
  const zMasaCiala = new Set(exercises.filter((e) => e.bodyweight).map((e) => e.id));
  const serieSesji = (x: SportItem) => setsHistory.find((s) => s.sessionId === x.sessionId)?.sets ?? [];
  const objetoscSesji = (x: SportItem) => ({ kg: sessionVolume(serieSesji(x), zMasaCiala, profile.weightKg) });
  const dystans = i.distanceKm !== null ? `${formatKm(i.distanceKm)} km` : "—";
  const kcal = i.kcal !== null ? `≈ ${i.kcal}` : "—";
  const trudnosc = i.difficulty !== null ? `${i.difficulty}/10` : "—";
  const trwanie = i.durationS !== null ? formatDuration(i.durationS) : formatDuration(i.durationMin * 60);
  const szablon = i.templateId ? templates.find((t) => t.id === i.templateId) : undefined;
  let pola: [string, string][];
  let cwiczenia: { n: string; v: string }[] = [];
  let akcja: string;
  if (i.kind === "run") {
    pola = i.planned
      ? [["Plan", dystans], ["Start", godzina(i.startMin)], ["Kcal", "—"]]
      : [["Dystans", dystans], ["Czas", trwanie], ["Tempo", i.distanceKm && i.durationS ? `${formatPace(i.durationS / i.distanceKm)} /km` : "—"], ["Kcal", kcal]];
    akcja = i.planned ? "Uzupełnij dane" : "Edytuj bieg";
  } else if (i.kind === "other") {
    pola = i.planned
      ? [["Start", godzina(i.startMin)], ["Plan", dystans], ["Rodzaj", "inna aktywność"], ["Kcal", "—"]]
      : [["Czas", trwanie], i.distanceKm !== null ? ["Dystans", dystans] : ["Trudność", trudnosc], ["Kcal", kcal], ["Start", godzina(i.startMin)]];
    akcja = i.planned ? "Uzupełnij dane" : "Edytuj aktywność";
  } else {
    const serie = serieSesji(i);
    const ids = [...new Set(serie.map((x) => x.exercise_id))];
    cwiczenia = serie.length
      ? ids.map((id) => {
          const jej = serie.filter((x) => x.exercise_id === id && x.done);
          const naj = jej.sort((a, b) => (b.weight_kg ?? 0) - (a.weight_kg ?? 0) || (b.reps ?? 0) - (a.reps ?? 0))[0];
          return { n: nazwy.get(id) ?? "", v: i.planned || !naj ? "jak ostatnio" : `${naj.weight_kg !== null ? liczba(naj.weight_kg) : "mc"} × ${naj.reps ?? "—"}` };
        })
      : (szablon?.items ?? []).map((p) => ({ n: p.exerciseName, v: "jak ostatnio" }));
    pola = i.planned
      ? [["Szablon", szablon?.name ?? "—"], ["Start", godzina(i.startMin)], ["Ćwiczenia", String(cwiczenia.length)], ["Serie", String(serie.length || (szablon?.items.reduce((a, p) => a + p.sets_count, 0) ?? 0))]]
      : [["Objętość", `${formatVolume(objetoscSesji(i).kg)} kg`], ["Serie", plPlural(serie.length, "seria", "serie", "serii")], ["Czas", trwanie], ["Trudność", trudnosc]];
    akcja = i.planned ? "Rozpocznij trening" : "Otwórz trening";
  }
  return { pola, cwiczenia, akcja };
}

// Rekordy: biegi i trasy, potem dwa najwyższe szacowane 1RM
export function sportRecords(items: SportItem[], dane: Dane): Rekord[] {
  const { exercises, setsHistory } = dane;
  const silowe: (Rekord & { kg: number })[] = [];
  for (const cw of exercises) {
    let naj: (Rekord & { kg: number }) | null = null;
    for (const sesja of setsHistory.filter((x) => x.completed)) {
      for (const seria of sesja.sets) {
        if (seria.exercise_id !== cw.id || !seria.done || !seria.weight_kg || !seria.reps || seria.set_type === "W" || seria.set_type === "D") continue;
        const kg = epley1rm(seria.weight_kg, seria.reps);
        if (!naj || kg > naj.kg) {
          naj = { key: cw.id, label: `${cw.name} · 1RM`, value: `${liczba(kg)} kg`, date: sesja.startLocal.slice(0, 10), kind: "gym", itemKey: `s:${sesja.sessionId}`, kg };
        }
      }
    }
    if (naj) silowe.push(naj);
  }
  return [...runRecords(items, formatDuration), ...silowe.sort((a, b) => b.kg - a.kg).slice(0, 2)];
}

export const czas = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return h > 0 ? `${h} h ${String(m).padStart(2, "0")} min` : `${m} min`;
};

// Liczba okresu, porównanie, kafle i słupki karty wykresu
export function periodSummary(items: SportItem[], filtr: Filtr, okres: Okres, kotwica: IsoDate, today: IsoDate, dane: Dane) {
  const zMasaCiala = new Set(dane.exercises.filter((x) => x.bodyweight).map((x) => x.id));
  const volume = (i: SportItem) => {
    const serie = dane.setsHistory.find((x) => x.sessionId === i.sessionId)?.sets ?? [];
    return { kg: sessionVolume(serie, zMasaCiala, dane.profile.weightKg), sets: serie.length };
  };
  const zakres = periodRange(okres, kotwica, dane.profile.weekStart);
  const poprzedni = periodRange(okres, shiftPeriod(okres, kotwica, -1), dane.profile.weekStart);
  const wOkresie = wZakresie(items, zakres.from, zakres.to);
  const przedtemWpisy = wZakresie(items, poprzedni.from, poprzedni.to);
  const biezacy = zakres.from <= today && today <= zakres.to;
  const wKm = filtr === "all" || filtr === "run";
  const razem = metric(wOkresie, filtr);
  const przedtem = metric(przedtemWpisy, filtr);
  const plan = metric(wOkresie.filter((i) => i.date >= today), filtr, true);
  const s = stats(wOkresie);
  const wykonane = wOkresie.filter((i) => !i.planned);

  const nazwaPoprzedniego =
    okres === "miesiac"
      ? MIESIACE[Number(poprzedni.from.slice(5, 7)) - 1]
      : okres === "rok"
        ? poprzedni.from.slice(0, 4)
        : `tydz. ${isoWeekNumber(poprzedni.bins[3].from)}`;

  // Plakietka obok dużej liczby: plan, porównanie procentowe albo (siłownia, inne) objętość / różnica
  let zmiana: { tekst: string; tone: BadgeTone };
  if (filtr === "gym") {
    zmiana = { tekst: `${liczba(Math.round(wykonane.reduce((a, i) => a + volume(i).kg, 0)))} kg objętości`, tone: "gray" };
  } else if (biezacy && razem === 0 && plan > 0) {
    zmiana = { tekst: wKm ? `plan ${liczba(plan)} km` : `${liczba(plan)} w planie`, tone: "gray" };
  } else if (przedtem === 0) {
    zmiana = { tekst: "brak porównania", tone: "gray" };
  } else if (wKm) {
    const procent = Math.round(((razem - przedtem) / przedtem) * 100);
    zmiana = { tekst: `${procent > 0 ? "+" : ""}${procent}% vs ${nazwaPoprzedniego}`, tone: procent > 0 ? "green" : procent < 0 ? "orange" : "gray" };
  } else {
    const roznica = razem - przedtem;
    zmiana = { tekst: `${roznica > 0 ? "+" : ""}${roznica} vs ${nazwaPoprzedniego}`, tone: "gray" };
  }

  const trudnosci = wykonane.flatMap((i) => (i.difficulty !== null ? [i.difficulty] : []));
  const trudnosc = trudnosci.length ? `${liczba(trudnosci.reduce((a, b) => a + b, 0) / trudnosci.length)}/10` : "—";
  const ile = new Map<string, number>();
  for (const i of wykonane) ile.set(i.title, (ile.get(i.title) ?? 0) + 1);
  const najczesciej = [...ile].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "—";
  const kafle =
    filtr === "gym"
      ? [
          ["Serie", String(wykonane.reduce((a, i) => a + volume(i).sets, 0))],
          ["Czas", czas(s.totalS)],
          ["Objętość / trening", wykonane.length ? `${liczba(Math.round(wykonane.reduce((a, i) => a + volume(i).kg, 0) / wykonane.length))} kg` : "—"],
          ["Śr. trudność", trudnosc],
        ]
      : filtr === "other"
        ? [["Aktywności", String(s.other)], ["Czas", czas(s.totalS)], ["Najczęściej", najczesciej], ["Śr. trudność", trudnosc]]
        : [
            ["Biegi", String(s.runs)],
            ["Śr. tempo", s.paceS !== null ? `${formatPace(s.paceS)} /km` : "—"],
            ["Czas", czas(s.totalS)],
            ["Siłownia", plPlural(s.gym, "trening", "treningi", "treningów")],
          ];

  const slupki = zakres.bins.map((b) => {
    const wpisy = wZakresie(items, b.from, b.to);
    const trwa = b.from <= today && today <= b.to;
    return {
      label: b.label,
      done: metric(wpisy, filtr),
      plan: metric(wpisy.filter((i) => i.date >= today), filtr, true),
      trwa,
      opis: barInfo(wpisy, filtr, today, trwa),
    };
  });
  const jednostka = wKm ? "km" : filtr === "gym" ? "treningi siłowe" : "inne aktywności";
  return { title: zakres.title, razem, plan, jednostka, zmiana, kafle, slupki };
}

// „Czas wg sportu”: wykonane treningi miesiąca według sportu, malejąco; w środku suma godzin
export function timeBySport(items: SportItem[], month: string) {
  const sekundy = new Map<string, { label: string; kind: SportItem["kind"]; color?: string; s: number }>();
  for (const i of items.filter((x) => !x.planned && x.date.startsWith(month))) {
    const label = i.kind === "run" ? "Bieg" : i.kind === "gym" ? "Siłownia" : i.title;
    const klucz = `${i.kind}:${label}`;
    const juz = sekundy.get(klucz) ?? { label, kind: i.kind, color: i.color, s: 0 };
    juz.s += i.durationS ?? i.durationMin * 60;
    sekundy.set(klucz, juz);
  }
  const razem = [...sekundy.values()].reduce((a, x) => a + x.s, 0);
  return {
    totalS: razem,
    totalHours: (razem / 3600).toFixed(1).replace(".", ","), // 1 miejsce po przecinku
    slices: [...sekundy.values()]
      .sort((a, b) => b.s - a.s)
      .map((x) => ({ label: x.label, kind: x.kind, color: x.color, seconds: x.s, minutes: Math.round(x.s / 60), duration: czas(x.s), percent: razem > 0 ? Math.round((x.s / razem) * 100) : 0 })),
  };
}

// „Tempo biegu”: biegi miesiąca z dystansem i czasem; „Spokojne” = bez interwałów.
// Oś Y odwrócona (szybciej u góry): domena zaokrąglona do 30 s.
export function paceSeries(items: SportItem[], month: string, tryb: "all" | "calm") {
  const biegi = items
    .filter((i) => !i.planned && i.kind === "run" && i.date.startsWith(month) && i.distanceKm && i.durationS && (tryb === "all" || i.runKind !== "intervals"))
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.startMin - b.startMin));
  const tempa = biegi.map((i) => i.durationS! / i.distanceKm!);
  const najszybsze = tempa.length ? Math.min(...tempa) : null;
  const [r, m] = month.split("-").map(Number);
  const dniMiesiaca = new Date(Date.UTC(r, m, 0)).getUTCDate();
  return {
    points: biegi.map((i, k) => ({
      key: i.key,
      date: i.date,
      day: Number(i.date.slice(8, 10)),
      paceS: tempa[k],
      label: formatPace(tempa[k]),
      tooltip: `${i.title} · ${i.date.slice(8, 10)}.${i.date.slice(5, 7)} · ${formatPace(tempa[k])} /km`,
      fastest: tempa[k] === najszybsze,
    })),
    domain: tempa.length ? { fastS: Math.floor(Math.min(...tempa) / 30) * 30, slowS: Math.ceil(Math.max(...tempa) / 30) * 30 } : null,
    xTicks: [1, 8, 15, 22, dniMiesiaca],
  };
}
