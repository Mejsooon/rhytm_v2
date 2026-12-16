"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { todayIso } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { awayClock } from "@/features/today/away-clock";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import type { Database } from "@/types/database";
import { mapHabits } from "./load-habits";
import {
  activeVersion,
  archivedSince,
  canCheck,
  currentStreak,
  isMinutes,
  linkOn,
  longestStreak,
  scheduleOn,
  TODAY_LIMIT,
  type Checks,
  type Habit,
  type HabitColorKey,
  type HabitIconKey,
  type HabitLink,
  type ScheduleType,
  type ScheduleVersion,
} from "./model";
import { streakLabel } from "./text";
import {
  checkInputSchema,
  godzina,
  habitArchiveUndoSchema,
  habitInputSchema,
  habitUndoSchema,
  idSchema,
  isoDateSchema,
  noteTextSchema,
  sleepInputSchema,
} from "./schemas";
import { limitResult } from "@/features/plan/limits";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
const BRAK_NAWYKU = "Nie znaleziono nawyku.";
const BRAK_BLOKU = "Wybierz powtarzalny blok z kalendarza.";
const PELNA_LISTA_DZIS = `Na Dziś jest już ${TODAY_LIMIT} z ${TODAY_LIMIT} nawyków. Wyłącz któryś, żeby dodać ten.`;

export type HabitInput = {
  name: string;
  schedule: {
    type: ScheduleType;
    weekdays: number[];
    timesPerWeek: number | null;
  };
  remindAt: string | null;
  showOnToday: boolean;
  goal?: { qty: number; unit: string } | null;
  // Zapisuje się razem z celem, a przy innej jednostce niż minuty zawsze jako false
  countsReading?: boolean;
  // Pominięte = nie ruszaj; blockId null = bez bloku
  icon?: HabitIconKey;
  color?: HabitColorKey;
  blockId?: string | null;
};

// Stan nawyku sprzed edycji: pola, a gdy edycja zmieniła blok, także wszystkie powiązania co do daty
export type HabitUndo = { input: HabitInput; links?: HabitLink[] };

// Stan sprzed archiwizacji albo przywrócenia: wersje od dnia przed zmianą i przełącznik Dziś.
// `day` = dzień zmiany; bez niego „Cofnij” po północy nie wie, które wersje są nowsze.
export type HabitArchiveUndo = {
  day: IsoDate;
  schedules: ScheduleVersion[];
  showOnToday: boolean;
};

export type SleepInput = {
  date: IsoDate;
  sleptAt: string;
  wokeAt: string;
  feeling: number | null; // 1–5
  tags: string[];
  note: string | null;
  wakeups?: number | null; // pominięte = nie ruszaj
};

// Dzisiejsza data w strefie profilu użytkownika; null przy błędzie zapytania
// (akcja ma wtedy zwrócić błąd, a nie liczyć „dziś” w strefie serwera).
// `date` z ekranu Dziś może być o dzień dalej, gdy w trakcie wyjazdu liczy on czas celu.
async function todayFor(
  supabase: SupabaseClient<Database>,
  userId: string,
  date?: IsoDate,
): Promise<IsoDate | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return null;
  const dzis = todayIso(safeTimezone(data?.timezone));
  return date && date > dzis ? ((await awayClock(supabase, userId))?.today ?? dzis) : dzis;
}

// Widoki, na które wpływa zmiana nawyku
function revalidateHabits() {
  revalidatePath("/nawyki");
  revalidatePath("/nawyki/[id]", "page");
  revalidatePath("/dzis");
  revalidatePath("/kalendarz");
  // Minuty z nawyków czytania
  revalidatePath("/nauka");
  revalidatePath("/nauka/kursy");
}

// Czy ekran Dziś jest pełny: aktywne nawyki z „Pokazuj na ekranie Dziś”, bez `pomin`; null przy błędzie zapytania.
// shortcut: dwa zapisy naraz mogą dać 6; gdyby to przeszkadzało, limit trzeba przenieść do bazy.
async function todayIsFull(
  supabase: SupabaseClient<Database>,
  userId: string,
  dzis: IsoDate,
  pomin?: string,
): Promise<boolean | null> {
  const { data: nawyki, error } = await supabase
    .from("habits")
    .select("*")
    .eq("user_id", userId)
    .eq("show_on_today", true);
  if (error) return null;
  const inne = (nawyki ?? []).filter((n) => n.id !== pomin);
  if (inne.length < TODAY_LIMIT) return false;
  const { data: wersje, error: bladWersji } = await supabase
    .from("habit_schedules")
    .select("*")
    .eq("user_id", userId)
    .in("habit_id", inne.map((n) => n.id));
  if (bladWersji) return null;
  return (
    mapHabits(inne, wersje ?? []).filter((h) => archivedSince(h, dzis) === null)
      .length >= TODAY_LIMIT
  );
}

// Które z podanych bloków są własne i powtarzalne; null przy błędzie zapytania
async function ownSeries(
  supabase: SupabaseClient<Database>,
  userId: string,
  ids: string[],
): Promise<string[] | null> {
  const { data, error } = await supabase
    .from("blocks")
    .select("id")
    .eq("user_id", userId)
    .in("id", ids)
    .not("recurrence", "is", null);
  return error ? null : (data ?? []).map((b) => b.id);
}

// `fitToday`: przy pełnej liście na Dziś zapisz bez pokazywania tam, zamiast zwracać błąd
export async function createHabit(
  input: HabitInput,
  o: { fitToday?: boolean } = {},
): Promise<ActionResult & { id?: string; hiddenFromToday?: boolean }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = habitInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU,
    };
  }
  const dane = parsed.data;
  const dzis = await todayFor(supabase, user.id);
  if (!dzis) return { ok: false, message: BLAD_ZAPISU };

  const pelna = dane.showOnToday && (await todayIsFull(supabase, user.id, dzis));
  if (pelna === null) return { ok: false, message: BLAD_ZAPISU };
  if (pelna && !o.fitToday) return { ok: false, message: PELNA_LISTA_DZIS };
  if (dane.blockId) {
    const serie = await ownSeries(supabase, user.id, [dane.blockId]);
    if (!serie) return { ok: false, message: BLAD_ZAPISU };
    if (serie.length === 0) return { ok: false, message: BRAK_BLOKU };
  }

  const { data: nawyk, error } = await supabase
    .from("habits")
    .insert({
      user_id: user.id,
      name: dane.name,
      remind_at: dane.remindAt,
      show_on_today: dane.showOnToday && !pelna,
      // Pominięte dostają wartości domyślne bazy
      icon: dane.icon,
      color: dane.color,
      // Cel tylko przy nawyku ilościowym; zwykły ma puste kolumny
      ...(dane.goal
        ? {
            goal_qty: dane.goal.qty,
            goal_unit: dane.goal.unit,
            counts_reading: isMinutes(dane.goal.unit) && dane.countsReading,
          }
        : {}),
    })
    .select("id")
    .single();
  if (error || !nawyk) return limitResult(error) ?? { ok: false, message: BLAD_ZAPISU };

  // Pierwsza wersja harmonogramu obowiązuje od dziś
  const { error: bladWersji } = await supabase.from("habit_schedules").insert({
    habit_id: nawyk.id,
    user_id: user.id,
    valid_from: dzis,
    schedule_type: dane.schedule.type,
    weekdays: dane.schedule.weekdays,
    times_per_week: dane.schedule.timesPerWeek,
  });
  const { error: bladBloku } =
    dane.blockId && !bladWersji
      ? await supabase.from("habit_blocks").insert({
          habit_id: nawyk.id,
          user_id: user.id,
          block_id: dane.blockId,
          valid_from: dzis,
        })
      : { error: null };
  if (bladWersji || bladBloku) {
    // Nie zostawiamy nawyku bez harmonogramu ani bez wybranego bloku
    const { error: bladCofniecia } = await supabase
      .from("habits")
      .delete()
      .eq("id", nawyk.id)
      .eq("user_id", user.id);
    if (bladCofniecia) {
      revalidateHabits();
      return {
        ok: false,
        message:
          "Nie udało się zapisać nawyku. Sprawdź listę nawyków i spróbuj ponownie.",
      };
    }
    return { ok: false, message: BLAD_ZAPISU };
  }

  revalidateHabits();
  return { ok: true, id: nawyk.id, ...(pelna ? { hiddenFromToday: true } : {}) };
}

// Zapis edycji: pola nawyku i harmonogram od dziś. Wspólne dla edycji i jej cofnięcia.
async function saveHabit(
  supabase: SupabaseClient<Database>,
  userId: string,
  habit: Habit,
  dane: z.output<typeof habitInputSchema>,
  dzis: IsoDate,
): Promise<ActionResult> {
  // Najpierw pola: gdyby zapis wersji potem się nie udał, zostaje tylko nowa nazwa/godzina — to nieszkodliwe.
  const { data: zmienione, error } = await supabase
    .from("habits")
    .update({
      name: dane.name,
      remind_at: dane.remindAt,
      show_on_today: dane.showOnToday,
      // Pominięte (undefined) nie trafiają do zapytania
      icon: dane.icon,
      color: dane.color,
      // undefined = nie ruszaj celu (formularz telefonu go nie zna)
      ...(dane.goal === undefined
        ? {}
        : {
            goal_qty: dane.goal?.qty ?? null,
            goal_unit: dane.goal?.unit ?? null,
            counts_reading: isMinutes(dane.goal?.unit ?? null) && dane.countsReading,
          }),
    })
    .eq("id", habit.id)
    .eq("user_id", userId)
    .select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!zmienione || zmienione.length === 0)
    return { ok: false, message: BRAK_NAWYKU };
  // Już tutaj (Next odświeża po zakończeniu akcji): ekran ma pokazać te pola także wtedy, gdy dalszy zapis się nie uda
  revalidateHabits();

  // Obowiązująca dziś: największe validFrom ≤ dziś (gdy wszystkie są w przyszłości — pierwsza)
  const obowiazujaca = scheduleOn(habit, dzis) ?? habit.schedules[0];
  // Nawyk w archiwum: edycja nie może go po cichu przywrócić
  if (obowiazujaca?.type === "paused") return { ok: true };

  // Nowa wersja harmonogramu tylko wtedy, gdy zmienił się typ, dni albo X
  const takaSama = (w: ScheduleVersion | null | undefined) =>
    !!w &&
    w.type === dane.schedule.type &&
    w.timesPerWeek === dane.schedule.timesPerWeek &&
    [...w.weekdays].sort().join(",") === dane.schedule.weekdays.join(",");
  if (takaSama(obowiazujaca)) return { ok: true };

  // Powrót do wersji sprzed dziś (brak, gdy nawyk powstał dziś): dzisiejsza zmiana jest cofana, więc usuwamy
  // wiersz z dzisiejszym valid_from, zamiast wstawiać drugą, identyczną wersję
  if (takaSama(scheduleOn(habit, addDays(dzis, -1)))) {
    const { error: bladUsuniecia } = await supabase
      .from("habit_schedules")
      .delete()
      .eq("habit_id", habit.id)
      .eq("user_id", userId)
      .eq("valid_from", dzis);
    return bladUsuniecia ? { ok: false, message: BLAD_ZAPISU } : { ok: true };
  }
  // Wersja z dzisiejszym valid_from (jeśli już jest) zostaje nadpisana
  const { error: bladZapisu } = await supabase.from("habit_schedules").upsert(
    {
      habit_id: habit.id,
      user_id: userId,
      valid_from: dzis,
      schedule_type: dane.schedule.type,
      weekdays: dane.schedule.weekdays,
      times_per_week: dane.schedule.timesPerWeek,
    },
    { onConflict: "habit_id,valid_from" },
  );
  return bladZapisu ? { ok: false, message: BLAD_ZAPISU } : { ok: true };
}

export async function updateHabit(
  id: string,
  input: HabitInput,
): Promise<ActionResult & { undo?: HabitUndo }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = habitInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU,
    };
  }
  const dane = parsed.data;

  const znalezione = await ownHabit(supabase, user.id, id);
  if (!znalezione.ok) return znalezione;
  const { dzis } = znalezione;
  const { data: powiazania, error: bladPowiazan } = await supabase
    .from("habit_blocks")
    .select("*")
    .eq("habit_id", id)
    .eq("user_id", user.id)
    .order("valid_from", { ascending: true });
  if (bladPowiazan) return { ok: false, message: BLAD_ZAPISU };
  const habit: Habit = {
    ...znalezione.habit,
    links: (powiazania ?? []).map((l) => ({
      blockId: l.block_id,
      from: l.valid_from,
      to: l.valid_to,
    })),
  };

  // Limit pilnuje tylko włączenia przełącznika: kto ma już więcej niż 5, niczego nie traci.
  // Nawyk z archiwum nie zajmuje miejsca, sprawdzi go przywrócenie.
  if (
    dane.showOnToday &&
    !habit.showOnToday &&
    archivedSince(habit, dzis) === null
  ) {
    const pelna = await todayIsFull(supabase, user.id, dzis, id);
    if (pelna === null) return { ok: false, message: BLAD_ZAPISU };
    if (pelna) return { ok: false, message: PELNA_LISTA_DZIS };
  }
  const zmianaBloku =
    dane.blockId !== undefined &&
    dane.blockId !== (linkOn(habit, dzis)?.blockId ?? null);
  if (zmianaBloku && dane.blockId) {
    const serie = await ownSeries(supabase, user.id, [dane.blockId]);
    if (!serie) return { ok: false, message: BLAD_ZAPISU };
    if (serie.length === 0) return { ok: false, message: BRAK_BLOKU };
  }

  const zapis = await saveHabit(supabase, user.id, habit, dane, dzis);
  if (!zapis.ok) return zapis;

  if (zmianaBloku) {
    // Kolejność: przyszłe, trwające, nowe. Po błędzie w połowie przeszłość jest cała, a powiązanie z dziś
    // nadal różni się od wybranego, więc ponowny zapis dokończy zmianę.
    const { error: bladPrzyszlych } = await supabase
      .from("habit_blocks")
      .delete()
      .eq("habit_id", id)
      .eq("user_id", user.id)
      .gte("valid_from", dzis);
    if (bladPrzyszlych) return { ok: false, message: BLAD_ZAPISU };
    // Także powiązanie z serią, która już się skończyła: ono nadal ma otwarty koniec
    const { error: bladZamkniecia } = await supabase
      .from("habit_blocks")
      .update({ valid_to: addDays(dzis, -1) })
      .eq("habit_id", id)
      .eq("user_id", user.id)
      .lt("valid_from", dzis)
      .or(`valid_to.is.null,valid_to.gte.${dzis}`);
    if (bladZamkniecia) return { ok: false, message: BLAD_ZAPISU };
    if (dane.blockId) {
      const { error: bladNowego } = await supabase.from("habit_blocks").insert({
        habit_id: id,
        user_id: user.id,
        block_id: dane.blockId,
        valid_from: dzis,
      });
      if (bladNowego) return { ok: false, message: BLAD_ZAPISU };
    }
  }

  // Nawyk w archiwum oddaje harmonogram sprzed przerwy (cofnięcie i tak go wtedy nie zapisuje)
  const przedtem = activeVersion(habit, dzis) ?? habit.schedules[0];
  return {
    ok: true,
    undo: {
      input: {
        name: habit.name,
        schedule: przedtem
          ? {
              type: przedtem.type,
              weekdays: przedtem.weekdays,
              timesPerWeek: przedtem.timesPerWeek,
            }
          : dane.schedule,
        remindAt: habit.remindAt,
        showOnToday: habit.showOnToday,
        goal:
          habit.goalQty && habit.goalUnit
            ? { qty: habit.goalQty, unit: habit.goalUnit }
            : null,
        countsReading: habit.countsReading,
        icon: habit.icon,
        color: habit.color,
      },
      ...(zmianaBloku ? { links: habit.links } : {}),
    },
  };
}

// „Cofnij” po edycji. Bez limitu na Dziś: oddaje stan, który już był (konto może mieć więcej niż 5).
export async function undoHabitEdit(
  id: string,
  undo: HabitUndo,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = habitUndoSchema.safeParse(undo);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  const dane = parsed.data;

  const znalezione = await ownHabit(supabase, user.id, id);
  if (!znalezione.ok) return znalezione;
  const { habit, dzis } = znalezione;
  if (!dane.links) return saveHabit(supabase, user.id, habit, dane.input, dzis);

  const { data: obecne, error: bladPowiazan } = await supabase
    .from("habit_blocks")
    .select("valid_from")
    .eq("habit_id", id)
    .eq("user_id", user.id);
  if (bladPowiazan) return { ok: false, message: BLAD_ZAPISU };
  // Blok usunięty albo zmieniony w jednorazowy w międzyczasie: wraca reszta, bez tego powiązania
  const serie = await ownSeries(supabase, user.id, [
    ...new Set(dane.links.map((l) => l.blockId)),
  ]);
  if (!serie) return { ok: false, message: BLAD_ZAPISU };
  const docelowe = dane.links.filter((l) => serie.includes(l.blockId));

  const zapis = await saveHabit(supabase, user.id, habit, dane.input, dzis);
  if (!zapis.ok) return zapis;

  // Najpierw znikają powiązania spoza „Cofnij”, potem wracają poprzednie: nic się po drodze nie nakłada,
  // a po błędzie to samo „Cofnij” można powtórzyć
  const zbedne = (obecne ?? [])
    .map((l) => l.valid_from)
    .filter((od) => !docelowe.some((l) => l.from === od));
  if (zbedne.length > 0) {
    const { error } = await supabase
      .from("habit_blocks")
      .delete()
      .eq("habit_id", id)
      .eq("user_id", user.id)
      .in("valid_from", zbedne);
    if (error) return { ok: false, message: BLAD_ZAPISU };
  }
  if (docelowe.length > 0) {
    const { error } = await supabase.from("habit_blocks").upsert(
      docelowe.map((l) => ({
        habit_id: id,
        user_id: user.id,
        block_id: l.blockId,
        valid_from: l.from,
        valid_to: l.to,
      })),
      { onConflict: "habit_id,valid_from" },
    );
    if (error) return { ok: false, message: BLAD_ZAPISU };
  }
  return { ok: true };
}

// Samo przypomnienie (wniosek „Przypomnij o…” i jego „Cofnij”); w Ustawieniach działa osobna akcja z siatką co 5 min
export async function setHabitReminder(
  id: string,
  remindAt: string | null,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (
    !idSchema.safeParse(id).success ||
    !godzina.nullable().safeParse(remindAt).success
  )
    return { ok: false, message: BLAD_ZAPISU };

  const { data, error } = await supabase
    .from("habits")
    .update({ remind_at: remindAt })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data || data.length === 0) return { ok: false, message: BRAK_NAWYKU };

  revalidateHabits();
  revalidatePath("/ustawienia/powiadomienia");
  return { ok: true };
}

// Do Kosza na 30 dni, z historią, notatkami i powiązaniami z blokami
export async function deleteHabit(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  if (!idSchema.safeParse(id).success) return { ok: false, message: BLAD_ZAPISU };

  const { error } = await supabase.rpc("trash_habit", { p_id: id });
  if (error) return { ok: false, message: error.code === "P0002" ? BRAK_NAWYKU : BLAD_ZAPISU };
  odswiezPoUsunieciu();
  return { ok: true };
}

// Bez /nawyki/[id]: odświeżona trasa usuniętego nawyku dałaby mignięcie 404 przed przejściem na listę
function odswiezPoUsunieciu() {
  for (const adres of ["/nawyki", "/dzis", "/kalendarz", "/ustawienia/kosz"]) revalidatePath(adres);
}

// Z pominięciem Kosza: „Cofnij” dodania i „Usuń na zawsze” w Archiwum
export async function discardHabit(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (!idSchema.safeParse(id).success)
    return { ok: false, message: BLAD_ZAPISU };

  // Wersje, odhaczenia i notatki usuwa kaskada w bazie
  const { data: usuniete, error } = await supabase
    .from("habits")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!usuniete || usuniete.length === 0)
    return { ok: false, message: BRAK_NAWYKU };

  odswiezPoUsunieciu();
  return { ok: true };
}

// Przypięcie w pasku bocznym (web); pasek jest w powłoce, więc odświeżamy cały układ
export async function setHabitPinned(id: string, pinned: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (!idSchema.safeParse(id).success || typeof pinned !== "boolean")
    return { ok: false, message: BLAD_ZAPISU };

  const { data, error } = await supabase
    .from("habits")
    .update({ pinned })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data || data.length === 0) return { ok: false, message: BRAK_NAWYKU };

  revalidatePath("/", "layout");
  return { ok: true };
}

// Seria jako powiadomienie: progi 7, 10, 14, 21, 30, potem co 30 dni, tylko serie dniowe (X/tydz. pomijamy).
// Ref <nawyk>:<długość> z unikalnością na dzień w bazie: odznaczenie i ponowne odhaczenie nie dubluje.
// after(): zapis wraca, zanim zacznie się ta praca. Best-effort: stara baza bez funkcji albo błąd odczytu
// nie psują zapisu.
// shortcut: odhaczenia z 400 dni (pod limitem 1000 wierszy PostgREST), więc progi > ~400 nie padną,
// a „najdłuższa seria” jest liczona z tego okna; przy dłuższych seriach — okno z paginacją.
function notifyStreak(
  supabase: SupabaseClient<Database>,
  userId: string,
  habit: Habit,
  dzis: IsoDate,
) {
  after(async () => {
    try {
      const { data: odhaczenia, error: bladOdhaczen } = await supabase
        .from("habit_checks")
        .select("date")
        .eq("habit_id", habit.id)
        .eq("user_id", userId)
        .gte("date", addDays(dzis, -400));
      if (bladOdhaczen) throw new Error(bladOdhaczen.message);
      const checks: Checks = new Map([[habit.id, new Set((odhaczenia ?? []).map((c) => c.date))]]);
      // weekStart liczy się tylko w seriach tygodniowych, które i tak pomijamy
      const seria = currentStreak(habit, checks, dzis, "mon");
      const prog = [7, 10, 14, 21, 30].includes(seria.value) || (seria.value > 30 && seria.value % 30 === 0);
      if (seria.unit !== "days" || !prog) return;
      const najdluzsza = longestStreak(habit, checks, dzis, "mon");
      const { error: bladRpc } = await supabase.rpc("add_event_notification", {
        p_kind: "streak",
        p_ref: `${habit.id}:${seria.value}`,
        p_title: `${habit.name}: ${seria.value} dni z rzędu`,
        p_body: `Nawyki · najdłuższa seria to ${streakLabel(najdluzsza)}`,
        p_url: `/nawyki/${habit.id}`,
      });
      if (bladRpc) console.error("add_event_notification (seria):", bladRpc.message);
    } catch (e) {
      console.error("Powiadomienie o serii:", e);
    }
  });
}

// `minutes`: minuty sprzed odznaczenia, oddawane przez „Cofnij”. Bez nich odhaczenie zapisuje cel w minutach,
// a powtórne nie rusza tego, co już jest zapisane.
export async function setHabitCheck(
  habitId: string,
  date: IsoDate,
  done: boolean,
  minutes?: number,
): Promise<ActionResult & { removedQty?: number; removedMinutes?: number }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = checkInputSchema.safeParse({ habitId, date, done, minutes });
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU,
    };
  }

  // Własny nawyk (RLS i tak ukrywa cudze)
  const { data: nawyk, error } = await supabase
    .from("habits")
    .select("*")
    .eq("id", habitId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!nawyk) return { ok: false, message: BRAK_NAWYKU };

  const dzis = await todayFor(supabase, user.id, date);
  if (!dzis) return { ok: false, message: BLAD_ZAPISU };
  if (date > dzis)
    return { ok: false, message: "Tego dnia nie można odhaczyć." };

  // Odznaczać wolno każdy dzień ≤ dziś (także odhaczenie osierocone zmianą harmonogramu);
  // odhaczać tylko dni, na które pozwala harmonogram
  let habit: Habit | null = null;
  if (done) {
    const { data: wersje, error: bladWersji } = await supabase
      .from("habit_schedules")
      .select("*")
      .eq("habit_id", habitId);
    if (bladWersji) return { ok: false, message: BLAD_ZAPISU };
    [habit] = mapHabits([nawyk], wersje ?? []);
    if (!canCheck(habit, date, dzis)) {
      return { ok: false, message: "Tego dnia nie można odhaczyć." };
    }
  }

  const celMin = isMinutes(nawyk.goal_unit) ? nawyk.goal_qty : null;
  let removedMinutes: number | undefined;
  if (done) {
    // Powtórne odhaczenie tego samego dnia jest po cichu ignorowane
    const { error: bladZapisu } = await supabase
      .from("habit_checks")
      .upsert(
        { habit_id: habitId, user_id: user.id, date, ...(celMin && { minutes: minutes ?? celMin }) },
        { onConflict: "habit_id,date", ignoreDuplicates: !celMin || minutes === undefined },
      );
    if (bladZapisu) return { ok: false, message: BLAD_ZAPISU };
  } else {
    // Odznaczenie nieodhaczonego dnia nie jest błędem, więc nie sprawdzamy liczby wierszy
    const { data: zdjete, error: bladUsuniecia } = await supabase
      .from("habit_checks")
      .delete()
      .eq("habit_id", habitId)
      .eq("date", date)
      .eq("user_id", user.id)
      .select("minutes");
    if (bladUsuniecia) return { ok: false, message: BLAD_ZAPISU };
    // Odhaczenie bez zapisanych minut liczy się jako bieżący cel
    if (celMin && zdjete?.[0]) removedMinutes = Number(zdjete[0].minutes ?? celMin);
  }

  // Ręczne przełączenie dnia kasuje częściowy postęp; skasowana ilość wraca do wywołującego, żeby „Cofnij” mogło ją oddać
  let removedQty: number | undefined;
  if (nawyk.goal_qty) {
    const { data: usuniete, error: bladPostepu } = await supabase
      .from("habit_progress")
      .delete()
      .eq("habit_id", habitId)
      .eq("date", date)
      .eq("user_id", user.id)
      .select("qty");
    if (bladPostepu) return { ok: false, message: BLAD_ZAPISU };
    removedQty = usuniete?.[0]?.qty;
  }

  // Seria liczona po odhaczeniu dzisiejszego dnia (odhaczenie dnia z przeszłości nie daje powiadomienia)
  if (habit && date === dzis) notifyStreak(supabase, user.id, habit, dzis);

  revalidateHabits();
  return {
    ok: true,
    ...(removedQty !== undefined && { removedQty }),
    ...(removedMinutes !== undefined && { removedMinutes }),
  };
}

// Cel ilościowy: pełny cel = odhaczenie, mniej = sam postęp, 0 = nic. Przy celu w minutach odhaczenie trzyma
// wpisaną ilość, a minuty nadpisanego albo zdjętego odhaczenia wracają dla „Cofnij”.
export async function setHabitProgress(
  habitId: string,
  date: IsoDate,
  qty: number,
): Promise<ActionResult & { removedMinutes?: number }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = checkInputSchema.safeParse({ habitId, date, done: true });
  if (!parsed.success || !Number.isFinite(qty) || qty < 0 || qty > 100000)
    return { ok: false, message: BLAD_ZAPISU };

  const znalezione = await ownHabit(supabase, user.id, habitId, date);
  if (!znalezione.ok) return znalezione;
  const { habit, goalQty, dzis } = znalezione;
  if (goalQty === null || !canCheck(habit, date, dzis))
    return { ok: false, message: "Tego dnia nie można odhaczyć." };

  const minutowy = isMinutes(habit.goalUnit ?? null);
  let removedMinutes: number | undefined;
  if (minutowy) {
    const { data: bylo, error } = await supabase
      .from("habit_checks")
      .select("minutes")
      .eq("habit_id", habitId)
      .eq("date", date)
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) return { ok: false, message: BLAD_ZAPISU };
    if (bylo) removedMinutes = Number(bylo.minutes ?? goalQty);
  }

  const klucz = { habit_id: habitId, user_id: user.id, date };
  const usun = (tabela: "habit_checks" | "habit_progress") =>
    supabase
      .from(tabela)
      .delete()
      .eq("habit_id", habitId)
      .eq("date", date)
      .eq("user_id", user.id);

  const zapisy =
    qty >= goalQty
      ? [
          supabase
            .from("habit_checks")
            .upsert(
              { ...klucz, ...(minutowy && { minutes: qty }) },
              { onConflict: "habit_id,date", ignoreDuplicates: !minutowy },
            ),
          usun("habit_progress"),
        ]
      : [
          usun("habit_checks"),
          qty === 0
            ? usun("habit_progress")
            : supabase
                .from("habit_progress")
                .upsert({ ...klucz, qty }, { onConflict: "habit_id,date" }),
        ];
  for (const zapis of zapisy) {
    const { error } = await zapis;
    if (error) return { ok: false, message: BLAD_ZAPISU };
  }
  // Pełny cel = odhaczenie dnia, więc seria jak w setHabitCheck
  if (qty >= goalQty && date === dzis) notifyStreak(supabase, user.id, habit, dzis);

  revalidateHabits();
  return { ok: true, ...(removedMinutes !== undefined && { removedMinutes }) };
}

// Własny nawyk z harmonogramami i „dziś” użytkownika
async function ownHabit(
  supabase: SupabaseClient<Database>,
  userId: string,
  habitId: string,
  date?: IsoDate,
): Promise<
  | { ok: true; habit: Habit; goalQty: number | null; dzis: IsoDate }
  | { ok: false; message: string }
> {
  if (!idSchema.safeParse(habitId).success)
    return { ok: false, message: BLAD_ZAPISU };
  const { data: nawyk, error } = await supabase
    .from("habits")
    .select("*")
    .eq("id", habitId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!nawyk) return { ok: false, message: BRAK_NAWYKU };
  const { data: wersje, error: bladWersji } = await supabase
    .from("habit_schedules")
    .select("*")
    .eq("habit_id", habitId);
  if (bladWersji) return { ok: false, message: BLAD_ZAPISU };
  const dzis = await todayFor(supabase, userId, date);
  if (!dzis) return { ok: false, message: BLAD_ZAPISU };
  const [habit] = mapHabits([nawyk], wersje ?? []);
  return { ok: true, habit, goalQty: habit.goalQty ?? null, dzis };
}

// Archiwum = wersja „paused” od dziś. Przywrócenie wraca do harmonogramu sprzed przerwy.
// `fitToday` („Przywróć”): przy pełnej liście nawyk wraca bez pokazywania na Dziś.
// „Cofnij” obu zmian to undoHabitArchive, nie wywołanie w drugą stronę: archiwizacja potrafi przesunąć
// dzisiejszą wersję na wczoraj.
export async function setHabitArchived(
  habitId: string,
  archived: boolean,
  o: { fitToday?: boolean } = {},
): Promise<
  // Bez `undo`: harmonogram już był taki, więc „Cofnij” nie miałoby czego oddać.
  // `hiddenFromToday` tylko przy pełnej liście na Dziś: true = schowany, false = schowanie się nie udało
  | { ok: true; undo?: HabitArchiveUndo; hiddenFromToday?: boolean }
  | Extract<ActionResult, { ok: false }>
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const znalezione = await ownHabit(supabase, user.id, habitId);
  if (!znalezione.ok) return znalezione;
  const { habit, dzis } = znalezione;
  const ukryj =
    !archived &&
    !!o.fitToday &&
    habit.showOnToday &&
    (await todayIsFull(supabase, user.id, dzis, habitId));
  if (ukryj === null) return { ok: false, message: BLAD_ZAPISU };
  const poprzednia = activeVersion(habit, dzis) ?? habit.schedules[0];
  if (!poprzednia) return { ok: false, message: BLAD_ZAPISU };

  const wersja = (validFrom: IsoDate, type: ScheduleType) => ({
    habit_id: habitId,
    user_id: user.id,
    valid_from: validFrom,
    schedule_type: type,
    weekdays: type === "paused" ? [] : poprzednia.weekdays,
    times_per_week: type === "paused" ? null : poprzednia.timesPerWeek,
  });
  const zapisz = (...wiersze: ReturnType<typeof wersja>[]) =>
    supabase
      .from("habit_schedules")
      .upsert(wiersze, { onConflict: "habit_id,valid_from" });

  const bezZmian = (archivedSince(habit, dzis) !== null) === archived;
  if (bezZmian) {
    // Harmonogram już jest taki (drugi klik)
  } else if (
    (archived && scheduleOn(habit, addDays(dzis, -1))?.type === "paused") ||
    (!archived && archivedSince(habit, dzis) === dzis)
  ) {
    // Cofnięcie dzisiejszego przywrócenia albo dzisiejszej archiwizacji: bez śladu zmiany,
    // więc przerwa zachowuje pierwotną datę
    const { error } = await supabase
      .from("habit_schedules")
      .delete()
      .eq("habit_id", habitId)
      .eq("user_id", user.id)
      .eq("valid_from", dzis);
    if (error) return limitResult(error) ?? { ok: false, message: BLAD_ZAPISU };
  } else if (archived) {
    // Harmonogram z dzisiejszą datą przenosimy na wczoraj, inaczej „paused” by go nadpisało
    // (jednym zapytaniem, żeby błąd nie zostawił samego przesunięcia).
    // Zwykłe „Przywróć” tego samego dnia, bez „Cofnij”, zostawia ją na wczoraj.
    const { error } = await zapisz(
      ...(poprzednia.validFrom >= dzis
        ? [wersja(addDays(dzis, -1), poprzednia.type)]
        : []),
      wersja(dzis, "paused"),
    );
    if (error) return { ok: false, message: BLAD_ZAPISU };
  } else {
    const { error } = await zapisz(wersja(dzis, poprzednia.type));
    if (error) return limitResult(error) ?? { ok: false, message: BLAD_ZAPISU };
  }

  revalidateHabits();
  revalidatePath("/nawyki/archiwum");

  // Po harmonogramie: gdy ten zapis się nie uda, nawyk i tak jest przywrócony, tylko widać go też na Dziś
  let ukryty: boolean | undefined;
  if (ukryj) {
    const { error } = await supabase
      .from("habits")
      .update({ show_on_today: false })
      .eq("id", habitId)
      .eq("user_id", user.id);
    ukryty = !error;
  }
  return {
    ok: true,
    ...(bezZmian
      ? {}
      : {
          undo: {
            day: dzis,
            schedules: habit.schedules.filter((v) => v.validFrom >= addDays(dzis, -1)),
            showOnToday: habit.showOnToday,
          },
        }),
    ...(ukryty === undefined ? {} : { hiddenFromToday: ukryty }),
  };
}

// „Cofnij” po archiwizacji albo przywróceniu: oddaje dokładnie te wersje i ten przełącznik Dziś, bez limitu 5.
// Archiwizacja i przywrócenie ruszają tylko dzień zmiany i dzień przed nim, więc nowszych wersji nie dotykamy.
export async function undoHabitArchive(
  id: string,
  undo: HabitArchiveUndo,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = habitArchiveUndoSchema.safeParse(undo);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  const dane = parsed.data;

  const znalezione = await ownHabit(supabase, user.id, id);
  if (!znalezione.ok) return znalezione;
  const { habit, dzis } = znalezione;
  // Toast mógł przetrwać północ, ale nie dłużej
  if (dane.day > dzis || dane.day < addDays(dzis, -1))
    return { ok: false, message: BLAD_ZAPISU };

  const ruszany = (v: ScheduleVersion) =>
    v.validFrom >= addDays(dane.day, -1) && v.validFrom <= dane.day;
  const docelowe = dane.schedules.filter(ruszany);
  const zostaja = habit.schedules.filter((v) => !ruszany(v));
  // Bez żadnego harmonogramu poza przerwą nawyku nie dałoby się już przywrócić
  if (![...zostaja, ...docelowe].some((v) => v.type !== "paused"))
    return { ok: false, message: BLAD_ZAPISU };

  // Najpierw zapis (jedno zapytanie), potem usunięcie reszty: nawyk ani na chwilę nie zostaje bez wersji,
  // a po błędzie to samo „Cofnij” dokańcza. Powrót do aktywnych sprawdza limit Free w bazie.
  revalidateHabits();
  revalidatePath("/nawyki/archiwum");
  if (docelowe.length > 0) {
    const { error } = await supabase.from("habit_schedules").upsert(
      docelowe.map((v) => ({
        habit_id: id,
        user_id: user.id,
        valid_from: v.validFrom,
        schedule_type: v.type,
        weekdays: v.weekdays,
        times_per_week: v.timesPerWeek,
      })),
      { onConflict: "habit_id,valid_from" },
    );
    if (error) return limitResult(error) ?? { ok: false, message: BLAD_ZAPISU };
  }
  const zbedne = habit.schedules
    .filter(ruszany)
    .map((v) => v.validFrom)
    .filter((od) => !docelowe.some((v) => v.validFrom === od));
  if (zbedne.length > 0) {
    const { error } = await supabase
      .from("habit_schedules")
      .delete()
      .eq("habit_id", id)
      .eq("user_id", user.id)
      .in("valid_from", zbedne);
    if (error) return limitResult(error) ?? { ok: false, message: BLAD_ZAPISU };
  }
  if (dane.showOnToday !== habit.showOnToday) {
    const { error } = await supabase
      .from("habits")
      .update({ show_on_today: dane.showOnToday })
      .eq("id", id)
      .eq("user_id", user.id);
    if (error) return { ok: false, message: BLAD_ZAPISU };
  }
  return { ok: true };
}

export async function addHabitNote(
  habitId: string,
  date: IsoDate,
  text: string,
): Promise<ActionResult & { id?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsedText = noteTextSchema.safeParse(text);
  if (!isoDateSchema.safeParse(date).success)
    return { ok: false, message: BLAD_ZAPISU };
  if (!parsedText.success) {
    return {
      ok: false,
      message: parsedText.error.issues[0]?.message ?? BLAD_ZAPISU,
    };
  }

  const znalezione = await ownHabit(supabase, user.id, habitId);
  if (!znalezione.ok) return znalezione;
  const { habit, dzis } = znalezione;
  const poczatek = habit.schedules[0]?.validFrom;
  if (date > dzis || (poczatek && date < poczatek))
    return { ok: false, message: "Do tego dnia nie można dodać notatki." };

  const { data, error } = await supabase
    .from("habit_notes")
    .insert({
      habit_id: habitId,
      user_id: user.id,
      date,
      text: parsedText.data,
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: BLAD_ZAPISU };

  revalidateHabits();
  return { ok: true, id: data.id };
}

export async function deleteHabitNote(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (!idSchema.safeParse(id).success)
    return { ok: false, message: BLAD_ZAPISU };

  const { data, error } = await supabase
    .from("habit_notes")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!data || data.length === 0)
    return { ok: false, message: "Nie znaleziono notatki." };

  revalidateHabits();
  return { ok: true };
}

export async function saveSleepLog(input: SleepInput): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = sleepInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU,
    };
  }
  const dane = parsed.data;

  const dzis = await todayFor(supabase, user.id, dane.date);
  if (!dzis) return { ok: false, message: BLAD_ZAPISU };
  if (dane.date > dzis)
    return { ok: false, message: "Nie można zapisać snu z przyszłości." };

  // Jeden wpis na dzień pobudki: ponowny zapis tej samej daty nadpisuje wpis.
  // Tabela nie ma wyzwalacza updated_at, więc ustawiamy go sami.
  const { error } = await supabase.from("sleep_logs").upsert(
    {
      user_id: user.id,
      date: dane.date,
      slept_at: dane.sleptAt,
      woke_at: dane.wokeAt,
      feeling: dane.feeling,
      tags: dane.tags,
      note: dane.note,
      // Pominięte (undefined) nie trafia do zapytania, więc liczba z istniejącego wpisu zostaje
      wakeups: dane.wakeups,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,date" },
  );
  // Upsert zawsze tworzy albo nadpisuje własny wiersz (RLS odrzuca cudzy błędem), więc bez sprawdzania liczby wierszy
  if (error) return { ok: false, message: BLAD_ZAPISU };

  revalidateHabits();
  return { ok: true };
}

// „Cofnij” po pierwszym zapisie nocy; brak wpisu nie jest błędem, bo o to właśnie chodzi
export async function deleteSleepLog(date: IsoDate): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  if (!isoDateSchema.safeParse(date).success)
    return { ok: false, message: BLAD_ZAPISU };

  const { error } = await supabase
    .from("sleep_logs")
    .delete()
    .eq("user_id", user.id)
    .eq("date", date);
  if (error) return { ok: false, message: BLAD_ZAPISU };

  revalidateHabits();
  return { ok: true };
}
