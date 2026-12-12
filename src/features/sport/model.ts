// Sport: tempo, kcal, 1RM, objętość, rekordy, wystąpienia szablonów, statystyki tygodnia
// i siatka miesiąca — czyste funkcje. Daty to 'YYYY-MM-DD', godziny to czas ścienny bez strefy.
import {
  buildMonthGrid,
  type IsoDate,
} from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { Database } from "@/types/database";
import type { RunInput } from "./actions";
import { ACTIVITY_COLORS, activityKinds, type ActivityKindRow } from "./activities";

export type { IsoDate };

type Tables = Database["public"]["Tables"];
export type SessionRow = Tables["sport_sessions"]["Row"];
export type RunRow = Tables["runs"]["Row"];
export type GymSetRow = Tables["gym_sets"]["Row"];
export type TemplateRow = Tables["workout_templates"]["Row"];
export type TemplateItemRow = Tables["workout_template_items"]["Row"];
export type SkipRow = Tables["template_skips"]["Row"];
export type ExerciseRow = Tables["exercises"]["Row"];
export type ActivityRow = Tables["activities"]["Row"];

export type RunKind = "easy" | "tempo" | "intervals" | "long" | "race";

export const RUN_KIND_LABEL: Record<RunKind, string> = {
  easy: "Spokojny",
  tempo: "Tempo",
  intervals: "Interwały",
  long: "Długi bieg",
  race: "Zawody",
};

// Powody niezrobionego treningu i samopoczucie po biegu (lustro check-ów w bazie)
export type SkipReason = "no_time" | "tired" | "injury" | "weather" | "unexpected";

export const SKIP_REASONS: Record<SkipReason, string> = {
  no_time: "Brak czasu",
  tired: "Zmęczenie",
  injury: "Kontuzja",
  weather: "Pogoda",
  unexpected: "Coś wypadło",
};

export type Feeling = "great" | "good" | "hard" | "pain";

export const FEELINGS: Record<Feeling, string> = {
  great: "Świetnie",
  good: "Dobrze",
  hard: "Ciężko",
  pain: "Coś bolało",
};

export type SportItem = {
  key: string; // s:{id} dla sesji, t:{templateId}:{date} dla wystąpienia szablonu
  kind: "run" | "gym" | "other";
  // Kolor rodzaju innej aktywności
  color?: string;
  sessionId: string | null;
  templateId: string | null;
  // Dzień planu sesji z szablonu; po przeniesieniu inny niż `date`
  templateDate?: IsoDate | null;
  date: IsoDate;
  startMin: number;
  durationMin: number;
  title: string;
  planned: boolean;
  showInCalendar: boolean;
  // Dokładne czasy sesji; null dla wystąpień szablonu i sesji bez końca
  startLocal: string | null;
  endLocal: string | null;
  distanceKm: number | null;
  durationS: number | null;
  kcal: number | null;
  difficulty: number | null;
  runKind: RunKind | null;
  note: string | null;
  skipReason: SkipReason | null;
  feeling: Feeling | null;
  // Znaczniki z sport_sessions (brak dla wystąpień szablonu); status liczy sportStatus
  startedAt?: string | null;
  skippedAt?: string | null;
};

export type SportStatus = "planned" | "live" | "toConfirm" | "done" | "missed";
// „Teraz” w strefie profilu: dzień i minuty od północy
export type SportClock = { today: IsoDate; nowMin: number };

// Jedyny status treningu (Sport, Kalendarz, Dziś, pasek, Ctrl K). `startedAt` nie ma wpływu.
export function sportStatus(i: SportItem, c: SportClock): SportStatus {
  if (!i.planned) return "done";
  if (i.skippedAt) return "missed";
  const koniec = i.startMin + i.durationMin; // po północy przekracza 1440
  if (i.date > c.today) return "planned";
  if (i.date === c.today) {
    if (c.nowMin < i.startMin) return "planned";
    return c.nowMin < koniec ? "live" : "toConfirm";
  }
  return i.date === addDays(c.today, -1) && c.nowMin < koniec - 1440 ? "live" : "missed";
}

// Nazwa statusu w nazwie dostępnej treningu (Kalendarz) — te same słowa co przy blokach
export const SPORT_STATUS_LABEL: Record<SportStatus, string> = {
  planned: "Zaplanowane",
  live: "Trwa",
  toConfirm: "Do potwierdzenia",
  done: "Zrobione",
  missed: "Niezrobione",
};

// Stan sesji do „Cofnij”; null = sesja powstała w tej akcji, więc cofnięcie ją usuwa (bez template_skips)
export type SessionBefore = {
  startLocal: string;
  endLocal: string | null;
  showInCalendar: boolean;
  skippedAt: string | null;
  skipReason: SkipReason | null;
  distanceKm?: number | null;
  // Przeniesienie przejęło niedokończony wpis: cofnięcie oddaje go jako szkic, razem z seriami
  draft?: boolean;
} | null;

export function sessionBefore(
  s: Pick<SessionRow, "start_local" | "end_local" | "show_in_calendar" | "skipped_at" | "skip_reason" | "draft">,
): NonNullable<SessionBefore> {
  return {
    startLocal: s.start_local,
    endLocal: s.end_local,
    showInCalendar: s.show_in_calendar,
    skippedAt: s.skipped_at,
    skipReason: s.skip_reason as SkipReason | null,
    ...(s.draft && { draft: true }),
  };
}

const dwie = (n: number) => String(n).padStart(2, "0");

// 990 -> "16:30"
export const hhmm = (min: number) => `${dwie(Math.floor(min / 60))}:${dwie(min % 60)}`;

// Tempo w sekundach na kilometr
export function paceSPerKm(distanceKm: number, durationS: number): number {
  return durationS / distanceKm;
}

// 348 -> "5:48"
export function formatPace(s: number): string {
  const razem = Math.round(s);
  return `${Math.floor(razem / 60)}:${dwie(razem % 60)}`;
}

// 277 -> "4 h 37 min", 45 -> "45 min"
export function formatMinutes(min: number): string {
  return min >= 60 ? `${Math.floor(min / 60)} h ${dwie(min % 60)} min` : `${min} min`;
}

// 3725 -> "1:02:05", 2700 -> "45:00"
export function formatDuration(s: number): string {
  const razem = Math.round(s);
  const h = Math.floor(razem / 3600);
  const m = Math.floor((razem % 3600) / 60);
  const sek = razem % 60;
  return h > 0 ? `${h}:${dwie(m)}:${dwie(sek)}` : `${dwie(m)}:${dwie(sek)}`;
}

// Czas wpisany ręcznie: "58:00" (mm:ss), "1:02:05" (h:mm:ss) -> sekundy; zły zapis -> null
export function parseDuration(text: string): number | null {
  const m = text
    .trim()
    .match(/^(?:(\d{1,2}):([0-5]\d)|(\d{1,3}):([0-5]\d):([0-5]\d))$/);
  if (!m) return null;
  if (m[1] !== undefined) return Number(m[1]) * 60 + Number(m[2]);
  return Number(m[3]) * 3600 + Number(m[4]) * 60 + Number(m[5]);
}

// Dystans wpisany ręcznie: "10,5" albo "10.5" -> 10.5; zły zapis -> null
export function parseKm(text: string): number | null {
  const t = text.trim().replace(",", ".");
  return /^\d+(\.\d{1,3})?$/.test(t) ? Number(t) : null;
}

// 8 -> "8,0"
export function formatKm(km: number): string {
  return km.toFixed(1).replace(".", ",");
}

// 72.5 -> "72,5", null (masa ciała) -> "mc".
// Ćwiczenie z masą ciała (bodyweight): kg to dociążenie — null/0 -> "mc", 5 -> "mc + 5"
export function formatKg(kg: number | null, bodyweight = false): string {
  if (bodyweight) {
    if (kg === null || kg === 0) return "mc";
    return `mc + ${String(kg).replace(".", ",")}`;
  }
  if (kg === null) return "mc";
  return String(kg).replace(".", ",");
}

// Efektywny ciężar serii. Zwykłe ćwiczenie: wpisany ciężar (null = bez ciężaru).
// Ćwiczenie z masą ciała: waga z profilu + dociążenie (null/0 = brak); bez wagi w profilu -> null
// (seria nie liczy się do objętości, 1RM ani REKORDU).
export function effectiveKg(
  weightKg: number | null,
  bodyweight: boolean,
  profileWeight: number | null,
): number | null {
  if (!bodyweight) return weightKg;
  if (profileWeight === null) return null;
  return profileWeight + (weightKg ?? 0);
}

// Objętość: 5640 -> "5 640", 652.5 -> "652,5" (do 0,1; odstęp tysięcy jak w makietach)
export function formatVolume(kg: number): string {
  const [calosc, ulamek] = String(Math.round(kg * 10) / 10).split(".");
  const zOdstepami = calosc.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return ulamek ? `${zOdstepami},${ulamek}` : zOdstepami;
}

// ACSM: VO2 = 3,5 + 0,2 × prędkość [m/min]; kcal = VO2 × waga × minuty / 1000 × 5
export function runKcal(
  distanceKm: number,
  durationS: number,
  weightKg: number | null,
): number | null {
  if (weightKg === null) return null;
  const minuty = durationS / 60;
  const predkosc = (distanceKm * 1000) / minuty;
  const vo2 = 3.5 + 0.2 * predkosc;
  return Math.round(((vo2 * weightKg * minuty) / 1000) * 5);
}

// Godzina wpisana ręcznie: "7:30" -> 450; zły zapis -> null
export function parseHour(text: string): number | null {
  const m = text.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

// Zakres dystansu w oknach biegu (makieta); serwer przyjmuje do 300 km
export const BLAD_DYSTANSU = "Dystans musi być między 0,1 a 100 km.";
export const isRunKm = (km: number | null): km is number => km !== null && km >= 0.1 && km <= 100;

// Zrobiony trening ma datę najpóźniej dzisiejszą (okna i akcje zapisu)
export const BLAD_PRZYSZLOSCI = "Zrobiony trening nie może być w przyszłości.";

// Zmiana szablonu padła w połowie: tylko wtedy ekran pozwala wybrać ten sam szablon jeszcze raz
export const PRZERWANA_ZMIANA = "Szablon nie zmienił się do końca. Wybierz go jeszcze raz.";

// Formularz biegu (RunDialog) → ładunek saveRun albo błędy pól.
// Puste pole to null (bieg bez czasu jest planem); czas ponad 24 h sprawdza saveRun.
export function runFormInput(form: {
  id: string | null; // null = nowy bieg
  kind: RunKind;
  date: IsoDate;
  start: string;
  distanceText: string;
  durationText: string;
  difficulty: number | null;
  note: string;
  showInCalendar: boolean;
  plannedMin: number | null;
  feeling: Feeling | null;
  // Dystans edytowanego biegu: bez zmiany przechodzi także spoza zakresu okna
  savedKm?: number | null;
}):
  | { ok: true; input: RunInput }
  | { ok: false; errors: Partial<Record<keyof RunInput, string>> } {
  const bezDystansu = form.distanceText.trim() === "";
  const bezCzasu = form.durationText.trim() === "";
  const km = parseKm(form.distanceText);
  const sekundy = parseDuration(form.durationText);

  const start = parseHour(form.start);

  const errors: Partial<Record<keyof RunInput, string>> = {};
  if (start === null) errors.start = "Podaj godzinę w formacie GG:MM.";
  if (!bezCzasu && !sekundy)
    errors.durationS = "Czas wpisz jako mm:ss albo g:mm:ss, np. 45:52.";
  // Dystans jest wymagany przy czasie, plan może go nie mieć
  if (!isRunKm(km) && (km === null || km !== form.savedKm) && !(bezDystansu && bezCzasu)) errors.distanceKm = BLAD_DYSTANSU;
  if (start === null || Object.keys(errors).length > 0)
    return { ok: false, errors };

  const input: RunInput = {
    kind: form.kind,
    date: form.date,
    start: hhmm(start),
    distanceKm: bezDystansu ? null : km,
    durationS: bezCzasu ? null : sekundy,
    difficulty: form.difficulty,
    note: form.note,
    showInCalendar: form.showInCalendar,
    plannedMin: form.plannedMin,
    feeling: form.feeling,
  };
  if (form.id !== null) input.id = form.id;
  return { ok: true, input };
}

// Epley: kg × (1 + powt./30), zaokrąglone do 0,5
export function epley1rm(weightKg: number, reps: number): number {
  return Math.round(weightKg * (1 + reps / 30) * 2) / 2;
}

// Σ efektywny ciężar × powt. zrobionych serii; seria bez ciężaru to 0.
// bodyweightIds: id ćwiczeń z masą ciała; profileWeight: waga z profilu (null = brak)
export function sessionVolume(
  sets: {
    exercise_id: string;
    weight_kg: number | null;
    reps: number | null;
    done: boolean;
    set_type?: string;
  }[],
  bodyweightIds: ReadonlySet<string>,
  profileWeight: number | null,
): number {
  let suma = 0;
  for (const s of sets) {
    const kg = effectiveKg(
      s.weight_kg,
      bodyweightIds.has(s.exercise_id),
      profileWeight,
    );
    // Seria rozgrzewkowa nie liczy się do objętości (drop set liczy się)
    if (s.done && s.set_type !== "W" && kg !== null && s.reps !== null) {
      suma += kg * s.reps;
    }
  }
  return suma;
}

// Historia ćwiczeń (REKORD, „vs ostatnio”, „ost. 3×8”, karta rekordu, szczegóły ćwiczenia) liczy się
// tylko z zakończonych treningów (completed) — przyszły albo niedokończony trening z odhaczoną serią
// nie jest „wcześniejszą sesją”. Ekran treningu podaje swój trening jako zakończony (podgląd na żywo).
export type HistorySession = {
  sessionId: string;
  startLocal: string;
  completed: boolean;
  sets: GymSetRow[];
};

// Kolejność sesji w historii: startLocal, przy remisie sessionId (ta sama w każdym widoku)
export function historyOrder(
  a: Pick<HistorySession, "startLocal" | "sessionId">,
  b: Pick<HistorySession, "startLocal" | "sessionId">,
): number {
  if (a.startLocal !== b.startLocal)
    return a.startLocal < b.startLocal ? -1 : 1;
  if (a.sessionId !== b.sessionId) return a.sessionId < b.sessionId ? -1 : 1;
  return 0;
}

// Do rekordów i porównań liczą się zrobione serie robocze (N i F) — bez rozgrzewki (W) i drop setów (D)
const liczySieDoRekordu = (s: { done: boolean; set_type?: string }) =>
  s.done && s.set_type !== "W" && s.set_type !== "D";

// REKORD: zrobiona seria z (efektywnym) ciężarem > max ciężaru zrobionych serii tego ćwiczenia
// we wcześniejszych zakończonych sesjach. Pierwsza sesja nie daje rekordu; w jednej sesji
// plakietkę dostaje tylko najcięższa seria (przy remisie pierwsza wg set_no).
export function recordSetIds(
  history: HistorySession[],
  exerciseId: string,
  bodyweight: boolean,
  profileWeight: number | null,
): Set<string> {
  const wynik = new Set<string>();
  const posortowane = history.filter((h) => h.completed).sort(historyOrder);
  let poprzedniMax: number | null = null;

  for (const sesja of posortowane) {
    const zrobione = sesja.sets
      .filter(
        (s) =>
          s.exercise_id === exerciseId &&
          liczySieDoRekordu(s) &&
          effectiveKg(s.weight_kg, bodyweight, profileWeight) !== null,
      )
      .sort((a, b) => a.set_no - b.set_no);
    if (zrobione.length === 0) continue;

    let najciezsza = zrobione[0];
    let max = effectiveKg(
      najciezsza.weight_kg,
      bodyweight,
      profileWeight,
    ) as number;
    for (const s of zrobione) {
      const kg = effectiveKg(s.weight_kg, bodyweight, profileWeight) as number;
      if (kg > max) {
        najciezsza = s;
        max = kg;
      }
    }
    if (poprzedniMax !== null && max > poprzedniMax) wynik.add(najciezsza.id);
    poprzedniMax = poprzedniMax === null ? max : Math.max(poprzedniMax, max);
  }
  return wynik;
}

// „+2,5 kg vs ostatnio”: maks. ciężar zrobionych serii ćwiczenia w sesji sessionId − to samo
// w ostatniej wcześniejszej (wg historyOrder) zakończonej sesji z zrobioną serią z ciężarem tego ćwiczenia.
// null, gdy w jednej z nich nie ma zrobionej serii z ciężarem.
// Ćwiczenie z masą ciała porównuje efektywny ciężar (waga z profilu + dociążenie).
export function kgVsLast(
  history: HistorySession[],
  sessionId: string,
  exerciseId: string,
  bodyweight: boolean,
  profileWeight: number | null,
): number | null {
  const maksimum = (sets: GymSetRow[]) => {
    let max: number | null = null;
    for (const s of sets) {
      const kg = effectiveKg(s.weight_kg, bodyweight, profileWeight);
      if (s.exercise_id !== exerciseId || !liczySieDoRekordu(s) || kg === null)
        continue;
      if (max === null || kg > max) max = kg;
    }
    return max;
  };

  const biezaca = history.find((h) => h.sessionId === sessionId);
  if (!biezaca) return null;
  const teraz = maksimum(biezaca.sets);
  if (teraz === null) return null;

  // Ostatnia wcześniejsza (wg historyOrder) zakończona sesja z taką serią
  let poprzednia: { h: HistorySession; max: number } | null = null;
  for (const h of history) {
    if (!h.completed || historyOrder(h, biezaca) >= 0) continue;
    const max = maksimum(h.sets);
    if (max === null) continue;
    if (poprzednia === null || historyOrder(h, poprzednia.h) > 0)
      poprzednia = { h, max };
  }
  return poprzednia === null ? null : teraz - poprzednia.max;
}

// Pole „kg” w treningu: "72,5" / "72.5" -> 72.5; puste albo „mc” -> null (masa ciała);
// zły zapis albo poza 0–1000 (do 0,01) -> undefined
export function parseKgInput(text: string): number | null | undefined {
  const t = text.trim().replace(",", ".");
  if (t === "" || t.toLowerCase() === "mc") return null;
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(t)) return undefined;
  const kg = Number(t);
  return kg <= 1000 ? kg : undefined;
}

// Pole „powt.” w treningu: liczba całkowita 0–999; puste -> null; zły zapis -> undefined
export function parseRepsInput(text: string): number | null | undefined {
  const t = text.trim();
  if (t === "") return null;
  return /^\d{1,3}$/.test(t) ? Number(t) : undefined;
}

// "18:30:00" albo "18:30" -> minuty od północy
const minutyZGodziny = (godzina: string) =>
  Number(godzina.slice(0, 2)) * 60 + Number(godzina.slice(3, 5));

// Wystąpienia szablonów od plan_since (także minione), w dni z weekdays, bez template_skips
// i bez dat, na które istnieje już sesja z tego szablonu. Szkic wpisu nie zastępuje wystąpienia.
export function templateOccurrences(
  templates: TemplateRow[],
  skips: SkipRow[],
  sessions: SessionRow[],
  from: IsoDate,
  to: IsoDate,
): SportItem[] {
  const wynik: SportItem[] = [];
  const zajete = new Set([
    ...skips.map((s) => `${s.template_id}:${s.date}`),
    ...sessions.filter((s) => !s.draft).map((s) => `${s.template_id}:${s.template_date}`),
  ]);

  for (let data = from; data <= to; data = addDays(data, 1)) {
    const dzien = weekdayOf(data);
    for (const t of templates) {
      if (data < t.plan_since || !t.weekdays.includes(dzien)) continue;
      if (zajete.has(`${t.id}:${data}`)) continue;
      wynik.push({
        key: `t:${t.id}:${data}`,
        kind: "gym",
        sessionId: null,
        templateId: t.id,
        date: data,
        startMin: minutyZGodziny(t.start_time),
        durationMin: 90,
        title: t.name,
        planned: true,
        showInCalendar: true,
        startLocal: null,
        endLocal: null,
        distanceKm: null,
        durationS: null,
        kcal: null,
        difficulty: null,
        runKind: null,
        note: null,
        skipReason: null,
        feeling: null,
      });
    }
  }
  return wynik;
}

// Szacowany czas treningu z szablonu (makieta CMWorkoutTemplates): 5 min + serie × (45 s + przerwa)
export function estimateMinutes(items: { sets_count: number; rest_s: number }[]): number {
  if (items.length === 0) return 60;
  return Math.round(items.reduce((suma, i) => suma + i.sets_count * (0.75 + i.rest_s / 60), 5));
}

// Sesje (bieg + siłownia) jako elementy kalendarza.
// Bieg bez duration_s i trening siłowy bez completed to plan.
export function sessionItems(
  sessions: SessionRow[],
  runs: RunRow[],
  activities: ActivityRow[] = [],
  customKinds: ActivityKindRow[] = [],
): SportItem[] {
  const biegi = new Map(runs.map((r) => [r.session_id, r]));
  const inne = new Map(activities.map((a) => [a.session_id, a]));
  const kolory = new Map(activityKinds(customKinds).map((k) => [k.name.toLowerCase(), k.color]));

  return sessions.map((s) => {
    const bieg = s.type === "run" ? (biegi.get(s.id) ?? null) : null;
    const kind: SportItem["kind"] = s.type === "run" ? "run" : s.type === "other" ? "other" : "gym";
    const inna = kind === "other" ? (inne.get(s.id) ?? null) : null;
    const planned =
      kind === "run" ? !bieg || bieg.duration_s === null : !s.completed;
    const startMin = minutyZGodziny(s.start_local.slice(11, 16));

    let durationMin: number;
    if (s.end_local) {
      const koniec = minutyZGodziny(s.end_local.slice(11, 16));
      const dni =
        (Date.parse(s.end_local.slice(0, 10)) -
          Date.parse(s.start_local.slice(0, 10))) /
        86400000;
      durationMin = dni * 1440 + koniec - startMin;
    } else if (kind === "run") {
      durationMin =
        bieg && bieg.duration_s !== null
          ? Math.round(bieg.duration_s / 60)
          : 60;
    } else if (kind === "other") {
      durationMin = inna?.duration_s != null ? Math.round(inna.duration_s / 60) : 60;
    } else {
      durationMin = 90;
    }

    return {
      key: `s:${s.id}`,
      kind,
      sessionId: s.id,
      templateId: s.template_id,
      templateDate: s.template_date,
      date: s.start_local.slice(0, 10),
      startMin,
      durationMin,
      title: s.title,
      planned,
      showInCalendar: s.show_in_calendar,
      startLocal: s.start_local,
      endLocal: s.end_local,
      distanceKm: (bieg ?? inna)?.distance_km ?? null,
      durationS: (bieg ?? inna)?.duration_s ?? null,
      kcal: (bieg ?? inna)?.kcal ?? null,
      difficulty: kind === "gym" ? s.difficulty : ((bieg ?? inna)?.difficulty ?? null),
      ...(kind === "other" && { color: kolory.get(s.title.toLowerCase()) ?? ACTIVITY_COLORS[0] }),
      runKind: bieg ? (bieg.kind as RunKind) : null,
      note: s.note,
      skipReason: s.skip_reason as SkipReason | null,
      feeling: (bieg?.feeling ?? null) as Feeling | null,
      startedAt: s.started_at,
      skippedAt: s.skipped_at,
    };
  });
}

// Podgląd w kalendarzu głównym: kolor kategorii Sport i adres dymku tego treningu na /sport
export const SPORT_COLOR = "#c2410c";

// { date: "2026-11-19", key: "t:t1:2026-11-19" } -> "/sport?miesiac=2026-11&wybrany=t:t1:2026-11-19"
export function sportItemHref(item: Pick<SportItem, "date" | "key">): string {
  return `/sport?miesiac=${item.date.slice(0, 7)}&wybrany=${item.key}`;
}

// Statystyki 7 dni od weekStartDate: km i kcal tylko z wykonanych biegów,
// tempo = Σ czas / Σ km, done = wykonane sesje obu rodzajów.
export function weekStats(
  items: SportItem[],
  weekStartDate: IsoDate,
): { km: number; paceS: number | null; done: number; kcal: number } {
  const koniec = addDays(weekStartDate, 6);
  let km = 0;
  let sekundy = 0;
  let kcal = 0;
  let done = 0;

  for (const i of items) {
    if (i.date < weekStartDate || i.date > koniec || i.planned) continue;
    done += 1;
    if (i.kind === "run") {
      kcal += i.kcal ?? 0;
      // tempo tylko z biegów z dystansem i czasem naraz
      if (i.distanceKm !== null && i.durationS !== null) {
        km += i.distanceKm;
        sekundy += i.durationS;
      }
    }
  }
  return { km, paceS: km > 0 ? sekundy / km : null, done, kcal };
}

// Siatka miesiąca 6 × 7 dla 'YYYY-MM'
export function monthGrid(
  month: string,
  weekStart: "mon" | "sun",
): IsoDate[][] {
  const [r, m] = month.split("-").map(Number);
  const dni = buildMonthGrid(r, m - 1, weekStart).map((c) => c.date);
  return Array.from({ length: 6 }, (_, w) => dni.slice(w * 7, w * 7 + 7));
}

// "8–10" -> 8, "AMRAP" -> null
export function firstReps(repsText: string): number | null {
  const trafienie = repsText.match(/\d+/);
  return trafienie ? Number(trafienie[0]) : null;
}

// Przerwa w szablonie wpisywana jako "m:ss": "2:00" -> 120, "0:45" -> 45; do 30:00, zły zapis -> null
export function parseRest(text: string): number | null {
  const m = text.trim().match(/^(\d{1,2}):([0-5]\d)$/);
  if (!m) return null;
  const s = Number(m[1]) * 60 + Number(m[2]);
  return s <= 1800 ? s : null;
}

// Przerwa nowego ćwiczenia w szablonie (1:30), też przy „Zapisz jako szablon”
export const DOMYSLNA_PRZERWA_S = 90;

// 120 -> "2:00", 45 -> "0:45"
export function formatRest(s: number): string {
  return `${Math.floor(s / 60)}:${dwie(s % 60)}`;
}

// Polska odmiana z liczbą: 1 ćwiczenie, 2–4 ćwiczenia (bez 12–14), 5 ćwiczeń
export function plPlural(
  n: number,
  one: string,
  few: string,
  many: string,
): string {
  if (n === 1) return `${n} ${one}`;
  const j = n % 10;
  const d = n % 100;
  return `${n} ${j >= 2 && j <= 4 && (d < 12 || d > 14) ? few : many}`;
}

const DNI_KROTKO = ["", "pon", "wt", "śr", "czw", "pt", "sob", "nd"];

// „ostatnio: czw 12.11” — chwila last_used_at jako dzień w strefie profilu; brak -> "—"
export function formatLastUsed(iso: string | null, timeZone: string): string {
  if (!iso) return "—";
  const dzien = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
  return `${DNI_KROTKO[weekdayOf(dzien)]} ${dzien.slice(8, 10)}.${dzien.slice(5, 7)}`;
}

export type ExerciseKind = "wr" | "bw" | "wbw" | "dur" | "dist";

// Rodzaje pomiaru: nazwa, przykład i nagłówki kolumn (a = null: jedna kolumna)
export const EXERCISE_KINDS: Record<
  ExerciseKind,
  { label: string; hint: string; a: string | null; b: string }
> = {
  wr: { label: "Ciężar i powtórzenia", hint: "np. wyciskanie, przysiad, wiosłowanie", a: "kg", b: "Powt." },
  bw: { label: "Masa ciała", hint: "np. pompki, podciąganie, dipy", a: null, b: "Powt." },
  wbw: { label: "Masa ciała z obciążeniem", hint: "np. podciąganie z obciążeniem", a: "+kg", b: "Powt." },
  dur: { label: "Czas", hint: "np. plank, rozciąganie, mobilizacja", a: null, b: "Czas" },
  dist: { label: "Dystans i czas", hint: "np. rower, wioślarz, spacer farmera", a: "km", b: "Czas" },
};

// Rodzaj ćwiczenia; starsze ćwiczenia bez kind: z masą ciała mają kolumnę +kg (nie gubią dociążeń)
export function kindOf(e: { kind: string | null; bodyweight: boolean }): ExerciseKind {
  if (e.kind && e.kind in EXERCISE_KINDS) return e.kind as ExerciseKind;
  return e.bodyweight ? "wbw" : "wr";
}

export const isBodyweightKind = (k: ExerciseKind) => k === "bw" || k === "wbw";

// Typy serii w kolejności przełączania kliknięciem numeru
export const SET_TYPES = [
  { value: "N", label: null, name: "robocza" },
  { value: "W", label: "R", name: "rozgrzewkowa" },
  { value: "D", label: "D", name: "drop set" },
  { value: "F", label: "F", name: "do upadku" },
] as const;
export type SetType = (typeof SET_TYPES)[number]["value"];

// Etykiety serii ćwiczenia: robocze numerowane 1, 2, 3…, pozostałe literą
export function setLabels(sets: { set_type: string }[]): string[] {
  let nr = 0;
  return sets.map((s) => SET_TYPES.find((t) => t.value === s.set_type)?.label ?? String(++nr));
}

type WynikSerii = {
  weight_kg: number | null;
  reps: number | null;
  duration_s: number | null;
  distance_km: number | null;
};

// "72,5 × 5", "+10 × 10", "12 powt.", "1:00", "5,0 km · 25:00"; brak wyniku -> null
export function formatSet(s: WynikSerii, kind: ExerciseKind): string | null {
  if (kind === "dur") return s.duration_s === null ? null : formatDuration(s.duration_s);
  if (kind === "dist") {
    if (s.distance_km === null) return null;
    const km = `${formatKm(s.distance_km)} km`;
    return s.duration_s === null ? km : `${km} · ${formatDuration(s.duration_s)}`;
  }
  if (s.reps === null) return null;
  if (kind === "bw") return `${s.reps} powt.`;
  if (kind === "wbw") return s.weight_kg ? `+${formatKg(s.weight_kg)} × ${s.reps}` : `${s.reps} powt.`;
  return s.weight_kg === null ? `${s.reps} powt.` : `${formatKg(s.weight_kg)} × ${s.reps}`;
}

// „Poprzednio”: zrobione serie ćwiczenia z ostatniej wcześniejszej zakończonej sesji (po numerze)
export function previousSets(
  history: HistorySession[],
  sessionId: string,
  exerciseId: string,
): GymSetRow[] {
  const biezaca = history.find((h) => h.sessionId === sessionId);
  let wynik: { h: HistorySession; sets: GymSetRow[] } | null = null;
  for (const h of history) {
    if (!h.completed || h.sessionId === sessionId) continue;
    if (biezaca && historyOrder(h, biezaca) >= 0) continue;
    const zrobione = h.sets.filter((s) => s.exercise_id === exerciseId && s.done);
    if (zrobione.length === 0) continue;
    if (wynik === null || historyOrder(h, wynik.h) > 0) wynik = { h, sets: zrobione };
  }
  return wynik ? [...wynik.sets].sort((a, b) => a.set_no - b.set_no) : [];
}
