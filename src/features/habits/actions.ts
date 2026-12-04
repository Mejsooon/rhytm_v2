"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";

import type { IsoDate } from "@/components/controls/calendar-math";
import { todayIso } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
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
  longestStreak,
  type Checks,
  type Habit,
  type ScheduleType,
} from "./model";
import { streakLabel } from "./text";
import {
  checkInputSchema,
  habitInputSchema,
  idSchema,
  noteTextSchema,
  sleepInputSchema,
} from "./schemas";
import { limitResult } from "@/features/plan/limits";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
const BRAK_NAWYKU = "Nie znaleziono nawyku.";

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
};

export type SleepInput = {
  date: IsoDate;
  sleptAt: string;
  wokeAt: string;
  feeling: 1 | 2 | 3 | 4 | 5 | null;
  tags: string[];
  note: string | null;
};

// Dzisiejsza data w strefie profilu użytkownika; null przy błędzie zapytania
// (akcja ma wtedy zwrócić błąd, a nie liczyć „dziś” w strefie serwera)
async function todayFor(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<IsoDate | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return null;
  return todayIso(safeTimezone(data?.timezone));
}

// Widoki, na które wpływa zmiana nawyku
function revalidateHabits() {
  revalidatePath("/nawyki");
  revalidatePath("/nawyki/[id]", "page");
  revalidatePath("/dzis");
}

export async function createHabit(
  input: HabitInput,
): Promise<ActionResult & { id?: string }> {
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

  const { data: nawyk, error } = await supabase
    .from("habits")
    .insert({
      user_id: user.id,
      name: dane.name,
      remind_at: dane.remindAt,
      show_on_today: dane.showOnToday,
      // Kolumny tylko przy celu ilościowym, żeby zwykły nawyk zapisał się także przed migracją
      ...(dane.goal ? { goal_qty: dane.goal.qty, goal_unit: dane.goal.unit } : {}),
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
  if (bladWersji) {
    // Nie zostawiamy nawyku bez harmonogramu
    const { error: bladCofniecia } = await supabase
      .from("habits")
      .delete()
      .eq("id", nawyk.id);
    if (bladCofniecia) {
      return {
        ok: false,
        message:
          "Nie udało się zapisać nawyku. Sprawdź listę nawyków i spróbuj ponownie.",
      };
    }
    return { ok: false, message: BLAD_ZAPISU };
  }

  revalidateHabits();
  return { ok: true, id: nawyk.id };
}

export async function updateHabit(
  id: string,
  input: HabitInput,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) return { ok: false, message: BLAD_ZAPISU };
  const parsed = habitInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU,
    };
  }
  const dane = parsed.data;

  // Najpierw pola nawyku: zmiana z warunkiem user_id jest jednocześnie sprawdzeniem własności,
  // więc cudzy nawyk kończy się „nie znaleziono”, zanim dotkniemy harmonogramu.
  // Gdyby zapis wersji potem się nie udał, zostaje tylko nowa nazwa/godzina — to nieszkodliwe.
  const { data: zmienione, error } = await supabase
    .from("habits")
    .update({
      name: dane.name,
      remind_at: dane.remindAt,
      show_on_today: dane.showOnToday,
      // undefined = nie ruszaj celu (formularz telefonu go nie zna)
      ...(dane.goal === undefined
        ? {}
        : { goal_qty: dane.goal?.qty ?? null, goal_unit: dane.goal?.unit ?? null }),
    })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error) return { ok: false, message: BLAD_ZAPISU };
  if (!zmienione || zmienione.length === 0)
    return { ok: false, message: BRAK_NAWYKU };

  // Nowa wersja harmonogramu tylko wtedy, gdy zmienił się typ, dni albo X
  const dzis = await todayFor(supabase, user.id);
  if (!dzis) return { ok: false, message: BLAD_ZAPISU };
  const { data: wersje, error: bladWersji } = await supabase
    .from("habit_schedules")
    .select("*")
    .eq("habit_id", id)
    .order("valid_from", { ascending: true });
  if (bladWersji) return { ok: false, message: BLAD_ZAPISU };

  // Obowiązująca dziś: największe valid_from ≤ dziś (gdy wszystkie są w przyszłości — pierwsza);
  // zapytanie już sortuje rosnąco po valid_from
  const lista = wersje ?? [];
  const obowiazujaca =
    [...lista].reverse().find((w) => w.valid_from <= dzis) ?? lista[0];
  // Nawyk w archiwum: edycja nie może go po cichu przywrócić
  if (obowiazujaca?.schedule_type === "paused") {
    revalidateHabits();
    return { ok: true };
  }
  const zmienilSie =
    !obowiazujaca ||
    obowiazujaca.schedule_type !== dane.schedule.type ||
    obowiazujaca.times_per_week !== dane.schedule.timesPerWeek ||
    [...obowiazujaca.weekdays].sort().join(",") !==
      dane.schedule.weekdays.join(",");

  // Wersja obowiązująca przed dziś (największe valid_from < dziś); brak, gdy nawyk powstał dziś
  const przedDzis = [...lista].reverse().find((w) => w.valid_from < dzis);
  const powrotDoPoprzedniej =
    przedDzis !== undefined &&
    przedDzis.schedule_type === dane.schedule.type &&
    przedDzis.times_per_week === dane.schedule.timesPerWeek &&
    [...przedDzis.weekdays].sort().join(",") ===
      dane.schedule.weekdays.join(",");

  if (zmienilSie && powrotDoPoprzedniej) {
    // Dzisiejsza zmiana jest cofana: usuwamy wiersz z dzisiejszym valid_from, zamiast wstawiać
    // drugą, identyczną wersję — obowiązywać znów będzie ta sprzed dziś
    const { error: bladUsuniecia } = await supabase
      .from("habit_schedules")
      .delete()
      .eq("habit_id", id)
      .eq("valid_from", dzis);
    if (bladUsuniecia) return { ok: false, message: BLAD_ZAPISU };
  } else if (zmienilSie) {
    // Wersja z dzisiejszym valid_from (jeśli już jest) zostaje nadpisana
    const { error: bladZapisu } = await supabase.from("habit_schedules").upsert(
      {
        habit_id: id,
        user_id: user.id,
        valid_from: dzis,
        schedule_type: dane.schedule.type,
        weekdays: dane.schedule.weekdays,
        times_per_week: dane.schedule.timesPerWeek,
      },
      { onConflict: "habit_id,valid_from" },
    );
    if (bladZapisu) return { ok: false, message: BLAD_ZAPISU };
  }

  revalidateHabits();
  return { ok: true };
}

export async function deleteHabit(id: string): Promise<ActionResult> {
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

  // Bez /nawyki/[id]: odświeżona trasa usuniętego nawyku dałaby mignięcie 404 przed przejściem na listę
  revalidatePath("/nawyki");
  revalidatePath("/dzis");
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

export async function setHabitCheck(
  habitId: string,
  date: IsoDate,
  done: boolean,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = checkInputSchema.safeParse({ habitId, date, done });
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

  const dzis = await todayFor(supabase, user.id);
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

  if (done) {
    // Powtórne odhaczenie tego samego dnia jest po cichu ignorowane
    const { error: bladZapisu } = await supabase
      .from("habit_checks")
      .upsert(
        { habit_id: habitId, user_id: user.id, date },
        { onConflict: "habit_id,date", ignoreDuplicates: true },
      );
    if (bladZapisu) return { ok: false, message: BLAD_ZAPISU };
  } else {
    // Odznaczenie nieodhaczonego dnia nie jest błędem, więc nie sprawdzamy liczby wierszy
    const { error: bladUsuniecia } = await supabase
      .from("habit_checks")
      .delete()
      .eq("habit_id", habitId)
      .eq("date", date)
      .eq("user_id", user.id);
    if (bladUsuniecia) return { ok: false, message: BLAD_ZAPISU };
  }

  // Ręczne przełączenie dnia kasuje częściowy postęp (tabela pojawia się z migracją nawyków v2)
  if (nawyk.goal_qty) {
    const { error: bladPostepu } = await supabase
      .from("habit_progress")
      .delete()
      .eq("habit_id", habitId)
      .eq("date", date)
      .eq("user_id", user.id);
    if (bladPostepu) return { ok: false, message: BLAD_ZAPISU };
  }

  // Seria liczona po odhaczeniu dzisiejszego dnia (odhaczenie dnia z przeszłości nie daje powiadomienia)
  if (habit && date === dzis) notifyStreak(supabase, user.id, habit, dzis);

  revalidateHabits();
  return { ok: true };
}

// Cel ilościowy: pełny cel = odhaczenie, mniej = sam postęp, 0 = nic
export async function setHabitProgress(
  habitId: string,
  date: IsoDate,
  qty: number,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = checkInputSchema.safeParse({ habitId, date, done: true });
  if (!parsed.success || !Number.isFinite(qty) || qty < 0 || qty > 100000)
    return { ok: false, message: BLAD_ZAPISU };

  const znalezione = await ownHabit(supabase, user.id, habitId);
  if (!znalezione.ok) return znalezione;
  const { habit, goalQty, dzis } = znalezione;
  if (goalQty === null || !canCheck(habit, date, dzis))
    return { ok: false, message: "Tego dnia nie można odhaczyć." };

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
            .upsert(klucz, { onConflict: "habit_id,date", ignoreDuplicates: true }),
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
  return { ok: true };
}

// Własny nawyk z harmonogramami i „dziś” użytkownika
async function ownHabit(
  supabase: SupabaseClient<Database>,
  userId: string,
  habitId: string,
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
  const dzis = await todayFor(supabase, userId);
  if (!dzis) return { ok: false, message: BLAD_ZAPISU };
  const [habit] = mapHabits([nawyk], wersje ?? []);
  return { ok: true, habit, goalQty: habit.goalQty ?? null, dzis };
}

// Archiwum = wersja „paused” od dziś. Przywrócenie wraca do harmonogramu sprzed przerwy.
export async function setHabitArchived(
  habitId: string,
  archived: boolean,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const znalezione = await ownHabit(supabase, user.id, habitId);
  if (!znalezione.ok) return znalezione;
  const { habit, dzis } = znalezione;
  if ((archivedSince(habit, dzis) !== null) === archived) return { ok: true };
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
  const zapisz = (wiersz: ReturnType<typeof wersja>) =>
    supabase
      .from("habit_schedules")
      .upsert(wiersz, { onConflict: "habit_id,valid_from" });

  if (archived) {
    // Harmonogram z dzisiejszą datą przenosimy na wczoraj, inaczej „paused” by go nadpisało
    if (poprzednia.validFrom >= dzis) {
      const { error } = await zapisz(wersja(addDays(dzis, -1), poprzednia.type));
      if (error) return { ok: false, message: BLAD_ZAPISU };
    }
    const { error } = await zapisz(wersja(dzis, "paused"));
    if (error) return { ok: false, message: BLAD_ZAPISU };
  } else if (archivedSince(habit, dzis) === dzis) {
    // Cofnięcie tego samego dnia: bez śladu przerwy
    const { error } = await supabase
      .from("habit_schedules")
      .delete()
      .eq("habit_id", habitId)
      .eq("valid_from", dzis);
    if (error) return limitResult(error) ?? { ok: false, message: BLAD_ZAPISU };
  } else {
    const { error } = await zapisz(wersja(dzis, poprzednia.type));
    if (error) return limitResult(error) ?? { ok: false, message: BLAD_ZAPISU };
  }

  revalidateHabits();
  revalidatePath("/nawyki/archiwum");
  return { ok: true };
}

export async function addHabitNote(
  habitId: string,
  text: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsedId = idSchema.safeParse(habitId);
  const parsedText = noteTextSchema.safeParse(text);
  if (!parsedId.success) return { ok: false, message: BLAD_ZAPISU };
  if (!parsedText.success) {
    return {
      ok: false,
      message: parsedText.error.issues[0]?.message ?? BLAD_ZAPISU,
    };
  }

  const { data: nawyk, error: bladNawyku } = await supabase
    .from("habits")
    .select("id")
    .eq("id", habitId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (bladNawyku) return { ok: false, message: BLAD_ZAPISU };
  if (!nawyk) return { ok: false, message: BRAK_NAWYKU };

  const dzis = await todayFor(supabase, user.id);
  if (!dzis) return { ok: false, message: BLAD_ZAPISU };
  const { error } = await supabase.from("habit_notes").insert({
    habit_id: habitId,
    user_id: user.id,
    date: dzis,
    text: parsedText.data,
  });
  if (error) return { ok: false, message: BLAD_ZAPISU };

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

  const dzis = await todayFor(supabase, user.id);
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
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,date" },
  );
  // Upsert zawsze tworzy albo nadpisuje własny wiersz (RLS odrzuca cudzy błędem), więc bez sprawdzania liczby wierszy
  if (error) return { ok: false, message: BLAD_ZAPISU };

  revalidateHabits();
  return { ok: true };
}
