"use server";

// Potwierdzanie i przenoszenie wystąpień bloków na Dziś (spec „Dziś v3”: „Zostaw albo przenieś”, „Podsumuj dzień”).
// `date` to zawsze ORYGINALNA data wystąpienia (klucz w block_statuses, tasks i block_exceptions).
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { changeOccurrence } from "@/features/calendar/actions";
import { loadOccurrence } from "@/features/calendar/load-occurrence";
import { minutesNow } from "@/features/calendar/load-calendar";
import { idSchema, isoDateSchema, zadanieTytul } from "@/features/calendar/schemas";
import { awayClock } from "./away-clock";
import type { MissReason } from "./status-model";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
const NA_KLUCZU = { onConflict: "block_id,occurrence_date" };

const powod = z.enum(["no_time", "tired", "unexpected", "forgot"]).nullable().optional();
const termin = z.object({ date: isoDateSchema, startMin: z.number().int().min(0).max(1439) });

const setBlockStatusSchema = z
  .object({
    blockId: idSchema,
    date: isoDateSchema,
    status: z.enum(["done", "partial", "missed"]).nullable(),
    reason: powod,
  })
  .refine((s) => !s.reason || s.status === "missed", { message: BLAD_ZAPISU });

const moveOccurrenceSchema = z.object({
  blockId: idSchema,
  date: isoDateSchema,
  to: termin,
  scope: z.enum(["all", "rest"]),
});

const saveDaySummarySchema = z.object({
  items: z
    .array(
      z
        .object({
          blockId: idSchema,
          date: isoDateSchema,
          status: z.enum(["done", "missed", "move"]),
          reason: powod,
          to: termin.optional(),
        })
        .refine((p) => (!p.reason || p.status === "missed") && (p.status !== "move" || p.to !== undefined), {
          message: BLAD_ZAPISU,
        }),
    )
    .min(1)
    .max(200),
});

// Ustawia albo cofa (null) status wystąpienia, które już się zaczęło. Licznika przeniesień nie rusza.
// „partial” na starej bazie (check bez 'partial', błąd 23514) zapisuje się jako „done” z flagą `fallback`.
export async function setBlockStatus(input: {
  blockId: string;
  date: IsoDate;
  status: "done" | "partial" | "missed" | null;
  reason?: MissReason | null;
}): Promise<ActionResult & { fallback?: true }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = setBlockStatusSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  }
  const dane = parsed.data;

  const wczytane = await loadOccurrence(supabase, dane.blockId, dane.date);
  if (!wczytane) return { ok: false, message: "Nie znaleziono tego wystąpienia." };
  const { occurrence } = wczytane;

  const { data: profil } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("user_id", user.id)
    .maybeSingle();
  const strefa = safeTimezone(profil?.timezone);
  // Dzień i start wystąpienia po ewentualnym przesunięciu; w trakcie wyjazdu rozstrzyga też czas celu
  const przed = (z: { today: IsoDate; nowMin: number }) => occurrence.date > z.today || (occurrence.date === z.today && z.nowMin < occurrence.startMin);
  if (przed({ today: todayIso(strefa), nowMin: minutesNow(strefa) }) && przed((await awayClock(supabase, user.id)) ?? { today: "", nowMin: 0 })) {
    return { ok: false, message: "Ten blok jeszcze się nie zaczął." };
  }

  const wiersz = {
    block_id: dane.blockId,
    user_id: user.id,
    occurrence_date: dane.date,
    status: dane.status,
    reason: dane.status === "missed" ? (dane.reason ?? null) : null,
    decided_at: dane.status === null ? null : new Date().toISOString(),
  };
  let { error } = await supabase.from("block_statuses").upsert(wiersz, NA_KLUCZU);
  const fallback = error?.code === "23514" && dane.status === "partial";
  if (fallback) ({ error } = await supabase.from("block_statuses").upsert({ ...wiersz, status: "done" }, NA_KLUCZU));
  if (error) return { ok: false, message: BLAD_ZAPISU };

  revalidatePath("/dzis");
  revalidatePath("/kalendarz");
  revalidatePath("/nauka");
  revalidatePath("/nauka/kursy");
  revalidatePath("/projekty");
  revalidatePath("/projekty/[id]", "page");
  return fallback ? { ok: true, fallback: true } : { ok: true };
}

// Przenosi wystąpienie: cały blok („all”, jak przesunięcie w kalendarzu) albo tylko niezrobione zadania
// do nowego bloku jednorazowego („rest”, oryginał zostaje zrobiony).
export async function moveOccurrence(input: {
  blockId: string;
  date: IsoDate;
  to: { date: IsoDate; startMin: number };
  scope: "all" | "rest";
}): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = moveOccurrenceSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  }
  const dane = parsed.data;

  const wczytane = await loadOccurrence(supabase, dane.blockId, dane.date);
  if (!wczytane) {
    // Blok jednorazowy po przeniesieniu ma klucz z nową datą: drugi klik nie jest błędem
    const juzTam = await loadOccurrence(supabase, dane.blockId, dane.to.date);
    if (juzTam && !juzTam.occurrence.recurring && juzTam.occurrence.startMin === dane.to.startMin) {
      return { ok: true };
    }
    return { ok: false, message: "Nie znaleziono tego wystąpienia." };
  }
  const { block, occurrence } = wczytane;

  // Wystąpienie już stoi w tym terminie (np. drugi klik) — nic do zrobienia
  if (occurrence.date === dane.to.date && occurrence.startMin === dane.to.startMin) {
    return { ok: true };
  }

  const { data: profil } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("user_id", user.id)
    .maybeSingle();
  const strefa = safeTimezone(profil?.timezone);
  const minal = (z: { today: IsoDate; nowMin: number }) => dane.to.date < z.today || (dane.to.date === z.today && dane.to.startMin < z.nowMin);
  if (minal({ today: todayIso(strefa), nowMin: minutesNow(strefa) }) && minal((await awayClock(supabase, user.id)) ?? { today: "9999-12-31", nowMin: 0 })) {
    return { ok: false, message: "Wybierz termin w przyszłości." };
  }

  // Licznik przeniesień z wiersza wystąpienia (przed zmianą: blok jednorazowy zmieni datę klucza)
  const { data: wiersz } = await supabase
    .from("block_statuses")
    .select("moves")
    .eq("block_id", dane.blockId)
    .eq("occurrence_date", dane.date)
    .maybeSingle();
  const ruchy = (wiersz?.moves ?? 0) + 1;
  const teraz = new Date().toISOString();

  if (dane.scope === "all") {
    const wynik = await changeOccurrence({
      blockId: dane.blockId,
      date: dane.date,
      scope: "this",
      patch: { date: dane.to.date, startMin: dane.to.startMin },
    });
    if (!wynik.ok) return wynik;

    // Wystąpienie serii zachowuje klucz, blok jednorazowy dostaje nową datę.
    // Na nowym terminie wystąpienie znów jest zaplanowane, więc status wraca do pustego.
    // Błąd ignorujemy: blok już przeniesiony, licznik jest drugorzędny.
    await supabase.from("block_statuses").upsert(
      {
        block_id: dane.blockId,
        user_id: user.id,
        occurrence_date: occurrence.recurring ? dane.date : dane.to.date,
        status: null,
        reason: null,
        decided_at: null,
        moves: ruchy,
        moved_at: teraz,
      },
      NA_KLUCZU,
    );

    revalidatePath("/dzis");
    revalidatePath("/kalendarz");
    revalidatePath("/nauka");
    revalidatePath("/nauka/kursy");
    revalidatePath("/projekty");
    revalidatePath("/projekty/[id]", "page");
    return { ok: true };
  }

  // „Tylko niezrobione zadania” ma sens tylko przy części zrobionych (0 < d < t)
  const { data: zadania, error: bladZadan } = await supabase
    .from("tasks")
    .select("id, done")
    .eq("block_id", dane.blockId)
    .eq("occurrence_date", dane.date);
  if (bladZadan || !zadania) return { ok: false, message: BLAD_ZAPISU };
  const niezrobione = zadania.filter((z) => !z.done).map((z) => z.id);
  if (niezrobione.length === 0 || niezrobione.length === zadania.length) {
    return { ok: false, message: BLAD_ZAPISU };
  }
  if (dane.to.startMin + occurrence.durationMin > 1440) {
    return { ok: false, message: "Blok nie może przechodzić przez północ." };
  }

  // Nowy blok należy do projektu oryginału, także z Kosza (po przywróceniu wracają oba)
  const { data: powiazanie, error: bladPowiazania } = await supabase
    .from("project_blocks")
    .select("project_id, origin")
    .eq("block_id", dane.blockId)
    .maybeSingle();
  if (bladPowiazania) return { ok: false, message: BLAD_ZAPISU };

  const hh = String(Math.floor(dane.to.startMin / 60)).padStart(2, "0");
  const mm = String(dane.to.startMin % 60).padStart(2, "0");
  const { data: nowy, error: bladBloku } = await supabase
    .from("blocks")
    .insert({
      user_id: user.id,
      title: occurrence.title,
      category_id: occurrence.categoryId,
      note: occurrence.note,
      remind: occurrence.remind,
      duration_min: occurrence.durationMin,
      timezone: block.timezone,
      start_local: `${dane.to.date}T${hh}:${mm}:00`,
      recurrence: null,
    })
    .select("id")
    .single();
  if (bladBloku || !nowy) return { ok: false, message: BLAD_ZAPISU };

  // Przed zadaniami: zadanie projektu samo przypięłoby nowy blok jako „calendar”. Stały blok jest jeden, stąd „project”.
  if (powiazanie) {
    const { error: bladProjektu } = await supabase.rpc("set_block_project", {
      p_block: nowy.id,
      p_project: powiazanie.project_id,
      p_origin: powiazanie.origin === "series" ? "project" : powiazanie.origin,
    });
    if (bladProjektu) {
      await supabase.from("blocks").delete().eq("id", nowy.id);
      return { ok: false, message: BLAD_ZAPISU };
    }
  }

  const { error: bladPrzeniesienia } = await supabase
    .from("tasks")
    .update({ block_id: nowy.id, occurrence_date: dane.to.date, due_date: dane.to.date })
    .in("id", niezrobione);
  if (bladPrzeniesienia) {
    // Bez zadań nowy blok byłby pustą kopią (decyzja Mejsona 3)
    await supabase.from("blocks").delete().eq("id", nowy.id);
    return { ok: false, message: BLAD_ZAPISU };
  }

  // Błąd ignorujemy: zadania już przeniesione, ponowienie utworzyłoby drugi blok
  await supabase.from("block_statuses").upsert(
    {
      block_id: dane.blockId,
      user_id: user.id,
      occurrence_date: dane.date,
      status: "done",
      reason: null,
      decided_at: teraz,
      moves: ruchy,
      moved_at: teraz,
    },
    NA_KLUCZU,
  );

  revalidatePath("/dzis");
  revalidatePath("/kalendarz");
  revalidatePath("/nauka");
  revalidatePath("/nauka/kursy");
  revalidatePath("/projekty");
  revalidatePath("/projekty/[id]", "page");
  return { ok: true, id: nowy.id };
}

// Zapis „Podsumuj dzień”: statusy jednym upsertem, potem przeniesienia całych bloków po kolei.
export async function saveDaySummary(input: {
  items: {
    blockId: string;
    date: IsoDate;
    status: "done" | "missed" | "move";
    reason?: MissReason | null;
    to?: { date: IsoDate; startMin: number };
  }[];
}): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = saveDaySummarySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  }
  const pozycje = parsed.data.items;
  const teraz = new Date().toISOString();

  // shortcut: statusy bez sprawdzania, czy wystąpienie już się zaczęło (lista pochodzi z „Do potwierdzenia”); RLS pilnuje własności
  const statusy = pozycje
    .filter((p) => p.status !== "move")
    .map((p) => ({
      block_id: p.blockId,
      user_id: user.id,
      occurrence_date: p.date,
      status: p.status as "done" | "missed",
      reason: p.status === "missed" ? (p.reason ?? null) : null,
      decided_at: teraz,
    }));
  if (statusy.length > 0) {
    const { error } = await supabase.from("block_statuses").upsert(statusy, NA_KLUCZU);
    if (error) return { ok: false, message: BLAD_ZAPISU };
  }

  let zapisane = statusy.length;
  for (const p of pozycje) {
    if (p.status !== "move" || !p.to) continue;
    const wynik = await moveOccurrence({ blockId: p.blockId, date: p.date, to: p.to, scope: "all" });
    if (!wynik.ok) {
      return { ok: false, message: `Zapisano ${zapisane} z ${pozycje.length}. Spróbuj ponownie.` };
    }
    zapisane++;
  }

  revalidatePath("/dzis");
  revalidatePath("/kalendarz");
  revalidatePath("/nauka");
  revalidatePath("/nauka/kursy");
  revalidatePath("/projekty");
  revalidatePath("/projekty/[id]", "page");
  return { ok: true };
}

// ===== Przebieg dnia (Dziś wg „Rhytm Data Design”): Zakończ, Przedłuż, Cofnij, Z szablonu dnia =====

// Stan wiersza block_statuses sprzed zmiany (do „Cofnij”); null = wiersza nie było
export type PrevStatus = {
  status: "done" | "partial" | "missed" | null;
  reason: MissReason | null;
  decidedAt: string | null;
  moves: number;
  movedAt: string | null;
};

const prevStatusSchema = z
  .object({
    status: z.enum(["done", "partial", "missed"]).nullable(),
    reason: powod,
    decidedAt: z.string().max(40).nullable(),
    moves: z.number().int().min(0).max(999),
    movedAt: z.string().max(40).nullable(),
  })
  .nullable();

const kluczWystapienia = z.object({ blockId: idSchema, date: isoDateSchema });

const finishBlockSchema = kluczWystapienia.extend({
  status: z.enum(["done", "partial", "missed"]),
  // Niezrobione zadania: przenieś do wystąpienia `to` (jutro / następny blok kategorii) albo usuń
  rest: z
    .discriminatedUnion("kind", [
      z.object({ kind: z.literal("move"), to: kluczWystapienia }),
      z.object({ kind: z.literal("delete") }),
    ])
    .nullable(),
});

// Zadanie usunięte przy „Zakończ” (do przywrócenia z tym samym id)
const usunieteZadanie = z.object({
  id: idSchema,
  title: zadanieTytul,
  done: z.boolean(),
  done_at: z.string().max(40).nullable(),
  position: z.number().int(),
  due_date: isoDateSchema.nullable(),
  // Brak w danych z karty sprzed wdrożenia Projektów (tak samo `pinned`)
  project_task_id: idSchema.nullish(),
});

const undoFinishSchema = kluczWystapienia.extend({
  undo: z.object({
    status: prevStatusSchema,
    movedIds: z.array(idSchema).max(200),
    dueDate: isoDateSchema,
    deleted: z.array(usunieteZadanie).max(200),
    // Blok bez projektu, który przypięło przeniesione zadanie projektu
    pinned: idSchema.nullish(),
  }),
});

export type FinishUndo = z.infer<typeof undoFinishSchema>["undo"];

const restoreSchema = kluczWystapienia.extend({
  to: termin.extend({ durationMin: z.number().int().min(5).max(1440) }),
  // undefined = statusu nie ruszamy
  status: prevStatusSchema.optional(),
});

const templateSchema = z.object({ items: z.array(kluczWystapienia).min(1).max(50) });

// Poprzedni wiersz statusu (do „Cofnij”)
async function poprzedniStatus(
  supabase: Awaited<ReturnType<typeof createClient>>,
  blockId: string,
  date: IsoDate,
): Promise<PrevStatus | null> {
  const { data } = await supabase
    .from("block_statuses")
    .select("status, reason, decided_at, moves, moved_at")
    .eq("block_id", blockId)
    .eq("occurrence_date", date)
    .maybeSingle();
  if (!data) return null;
  return {
    status: data.status as PrevStatus["status"],
    reason: data.reason as MissReason | null,
    decidedAt: data.decided_at,
    moves: data.moves,
    movedAt: data.moved_at,
  };
}

// „Zakończ”: status wystąpienia + los niezrobionych zadań. Zwraca `undo` dla undoFinishBlock.
export async function finishBlock(input: {
  blockId: string;
  date: IsoDate;
  status: "done" | "partial" | "missed";
  rest: { kind: "move"; to: { blockId: string; date: IsoDate } } | { kind: "delete" } | null;
}): Promise<{ ok: true; fallback?: true; undo: FinishUndo; moved: number } | { ok: false; message: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = finishBlockSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU };
  const dane = parsed.data;

  const wczytane = await loadOccurrence(supabase, dane.blockId, dane.date);
  if (!wczytane) return { ok: false, message: "Nie znaleziono tego wystąpienia." };

  // Cel przeniesienia musi być innym, własnym wystąpieniem (RLS ukrywa cudze bloki)
  let cel: { blockId: string; date: IsoDate; day: IsoDate } | null = null;
  if (dane.rest?.kind === "move") {
    const { to } = dane.rest;
    if (to.blockId === dane.blockId && to.date === dane.date) return { ok: false, message: BLAD_ZAPISU };
    const docelowe = await loadOccurrence(supabase, to.blockId, to.date);
    if (!docelowe) return { ok: false, message: "Nie znaleziono bloku, do którego mają trafić zadania." };
    cel = { blockId: to.blockId, date: to.date, day: docelowe.occurrence.date };
  }

  const { data: zadania, error: bladZadan } = await supabase
    .from("tasks")
    .select("id, title, done, done_at, position, due_date, project_task_id")
    .eq("block_id", dane.blockId)
    .eq("occurrence_date", dane.date);
  if (bladZadan || !zadania) return { ok: false, message: BLAD_ZAPISU };
  const niezrobione = zadania.filter((t) => !t.done);
  const idy = niezrobione.map((t) => t.id);

  // Zadanie projektu przypina blok bez projektu (wyzwalacz w bazie): „Cofnij” musi go odpiąć
  let pinned: string | null = null;
  if (cel && niezrobione.some((t) => t.project_task_id)) {
    const { data: powiazanie, error } = await supabase
      .from("project_blocks")
      .select("block_id")
      .eq("block_id", cel.blockId)
      .maybeSingle();
    if (error) return { ok: false, message: BLAD_ZAPISU };
    if (!powiazanie) pinned = cel.blockId;
  }

  const status = await poprzedniStatus(supabase, dane.blockId, dane.date);
  // Status najpierw: tu jest sprawdzenie „blok jeszcze się nie zaczął”
  const zapis = await setBlockStatus({ blockId: dane.blockId, date: dane.date, status: dane.status });
  if (!zapis.ok) return zapis;

  const undo: FinishUndo = { status, movedIds: [], dueDate: wczytane.occurrence.date, deleted: [], pinned };
  if (idy.length > 0 && dane.rest) {
    const { error } = cel
      ? await supabase
          .from("tasks")
          .update({ block_id: cel.blockId, occurrence_date: cel.date, due_date: cel.day })
          .in("id", idy)
      : await supabase.from("tasks").delete().in("id", idy);
    if (error) {
      // Bez zadań status nie zgadzałby się z wyborem — wracamy do poprzedniego
      await supabase.from("block_statuses").upsert(
        {
          block_id: dane.blockId,
          user_id: user.id,
          occurrence_date: dane.date,
          status: status?.status ?? null,
          reason: status?.reason ?? null,
          decided_at: status?.decidedAt ?? null,
        },
        NA_KLUCZU,
      );
      return { ok: false, message: BLAD_ZAPISU };
    }
    if (cel) undo.movedIds = idy;
    else undo.deleted = niezrobione;
  }

  revalidatePath("/dzis");
  revalidatePath("/kalendarz");
  revalidatePath("/nauka");
  revalidatePath("/nauka/kursy");
  revalidatePath("/projekty");
  revalidatePath("/projekty/[id]", "page");
  return { ok: true, ...(zapis.fallback ? { fallback: true as const } : {}), undo, moved: undo.movedIds.length };
}

// „Cofnij” po „Zakończ”: poprzedni status, zadania wracają do wystąpienia, usunięte (zawsze niezrobione) wracają z tym samym id.
export async function undoFinishBlock(input: { blockId: string; date: IsoDate; undo: FinishUndo }): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = undoFinishSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  const { blockId, date, undo } = parsed.data;

  const { error } = await supabase.from("block_statuses").upsert(
    {
      block_id: blockId,
      user_id: user.id,
      occurrence_date: date,
      status: undo.status?.status ?? null,
      reason: undo.status?.reason ?? null,
      decided_at: undo.status?.decidedAt ?? null,
    },
    NA_KLUCZU,
  );
  if (error) return { ok: false, message: BLAD_ZAPISU };

  // Wracające zadania projektu przypięłyby blok, który był bez projektu
  const doOdpiecia = undo.pinned ? [undo.pinned] : [];
  if (undo.movedIds.length + undo.deleted.length > 0) {
    const { data: powiazanie, error: blad } = await supabase
      .from("project_blocks")
      .select("block_id")
      .eq("block_id", blockId)
      .maybeSingle();
    if (blad) return { ok: false, message: BLAD_ZAPISU };
    if (!powiazanie) doOdpiecia.push(blockId);
  }

  if (undo.movedIds.length > 0) {
    const { error: blad } = await supabase
      .from("tasks")
      .update({ block_id: blockId, occurrence_date: date, due_date: undo.dueDate })
      .in("id", undo.movedIds);
    if (blad) return { ok: false, message: BLAD_ZAPISU };
  }
  if (undo.deleted.length > 0) {
    // RLS: blok musi należeć do użytkownika
    const { error: blad } = await supabase
      .from("tasks")
      .insert(undo.deleted.map((t) => ({ ...t, done: false, done_at: null, user_id: user.id, block_id: blockId, occurrence_date: date })));
    if (blad) return { ok: false, message: BLAD_ZAPISU };
  }
  if (doOdpiecia.length > 0) {
    // Wyzwalacz przypina jako „calendar”
    const { error: blad } = await supabase.from("project_blocks").delete().in("block_id", doOdpiecia).eq("origin", "calendar");
    if (blad) return { ok: false, message: BLAD_ZAPISU };
  }

  revalidatePath("/dzis");
  revalidatePath("/kalendarz");
  revalidatePath("/nauka");
  revalidatePath("/nauka/kursy");
  revalidatePath("/projekty");
  revalidatePath("/projekty/[id]", "page");
  return { ok: true };
}

// „Przedłuż o 15 min”: koniec tego wystąpienia (seria się nie zmienia). `undo` → restoreOccurrence({ to: undo }).
export async function extendOccurrence(input: {
  blockId: string;
  date: IsoDate;
}): Promise<{ ok: true; undo: { date: IsoDate; startMin: number; durationMin: number } } | { ok: false; message: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = kluczWystapienia.safeParse(input);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };

  const wczytane = await loadOccurrence(supabase, parsed.data.blockId, parsed.data.date);
  if (!wczytane) return { ok: false, message: "Nie znaleziono tego wystąpienia." };
  const { occurrence } = wczytane;

  const wynik = await changeOccurrence({
    ...parsed.data,
    scope: "this",
    patch: { durationMin: occurrence.durationMin + 15 },
  });
  if (!wynik.ok) return wynik;

  revalidatePath("/dzis");
  return {
    ok: true,
    undo: { date: occurrence.date, startMin: occurrence.startMin, durationMin: occurrence.durationMin },
  };
}

// „Cofnij” po przesunięciu, przedłużeniu albo „Na dziś”: termin wystąpienia (także w przeszłości)
// i opcjonalnie poprzedni wiersz statusu. `date` = klucz wystąpienia TERAZ (blok jednorazowy po
// przeniesieniu ma klucz z nową datą).
export async function restoreOccurrence(input: {
  blockId: string;
  date: IsoDate;
  to: { date: IsoDate; startMin: number; durationMin: number };
  status?: PrevStatus | null;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = restoreSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };
  const dane = parsed.data;

  const wczytane = await loadOccurrence(supabase, dane.blockId, dane.date);
  if (!wczytane) return { ok: false, message: "Nie znaleziono tego wystąpienia." };
  const { occurrence } = wczytane;

  if (
    occurrence.date !== dane.to.date ||
    occurrence.startMin !== dane.to.startMin ||
    occurrence.durationMin !== dane.to.durationMin
  ) {
    const wynik = await changeOccurrence({
      blockId: dane.blockId,
      date: dane.date,
      scope: "this",
      patch: dane.to,
    });
    if (!wynik.ok) return wynik;
  }

  if (dane.status !== undefined) {
    // Blok jednorazowy zmienia klucz razem z datą
    const klucz = occurrence.recurring ? dane.date : dane.to.date;
    const p = dane.status;
    const { error } = await supabase.from("block_statuses").upsert(
      {
        block_id: dane.blockId,
        user_id: user.id,
        occurrence_date: klucz,
        status: p?.status ?? null,
        reason: p?.reason ?? null,
        decided_at: p?.decidedAt ?? null,
        moves: p?.moves ?? 0,
        moved_at: p?.movedAt ?? null,
      },
      NA_KLUCZU,
    );
    if (error) return { ok: false, message: BLAD_ZAPISU };
    // Wiersz pod starym kluczem bloku jednorazowego jest już nieaktualny
    if (klucz !== dane.date) {
      await supabase.from("block_statuses").delete().eq("block_id", dane.blockId).eq("occurrence_date", dane.date);
    }
  }

  revalidatePath("/dzis");
  revalidatePath("/kalendarz");
  revalidatePath("/nauka");
  revalidatePath("/nauka/kursy");
  revalidatePath("/projekty");
  revalidatePath("/projekty/[id]", "page");
  return { ok: true };
}

// „Z szablonu dnia”: bloki jednorazowe dziś z wybranych wystąpień (te same godziny, nazwy, kategorie
// i projekty, bez zadań). „Cofnij” = changeOccurrence({ blockId: id, date: dziś, scope: "this", delete: true, discard: true }) dla każdego id.
export async function insertFromTemplate(input: {
  items: { blockId: string; date: IsoDate }[];
}): Promise<{ ok: true; ids: string[] } | { ok: false; message: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = templateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: BLAD_ZAPISU };

  const { data: profil } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("user_id", user.id)
    .maybeSingle();
  const strefa = safeTimezone(profil?.timezone);
  const dzis = todayIso(strefa);

  const { data: powiazania, error: bladPowiazan } = await supabase
    .from("project_blocks")
    .select("block_id, project_id, projects!inner(id)")
    .in("block_id", parsed.data.items.map((k) => k.blockId))
    .is("projects.deleted_at", null)
    .in("projects.status", ["wip", "plan"]);
  if (bladPowiazan || !powiazania) return { ok: false, message: BLAD_ZAPISU };

  const wiersze = [];
  const przypiecia: { block_id: string; user_id: string; project_id: string; origin: string }[] = [];
  for (const k of parsed.data.items) {
    const wczytane = await loadOccurrence(supabase, k.blockId, k.date);
    if (!wczytane) return { ok: false, message: "Nie znaleziono tego wystąpienia." };
    const o = wczytane.occurrence;
    const hh = String(Math.floor(o.startMin / 60)).padStart(2, "0");
    const mm = String(o.startMin % 60).padStart(2, "0");
    // Id nadajemy tutaj, żeby projekt trafił do właściwego bloku
    const id = crypto.randomUUID();
    const projekt = powiazania.find((p) => p.block_id === k.blockId);
    if (projekt) przypiecia.push({ block_id: id, user_id: user.id, project_id: projekt.project_id, origin: "calendar" });
    wiersze.push({
      id,
      user_id: user.id,
      title: o.title,
      category_id: o.categoryId,
      note: o.note,
      remind: o.remind,
      duration_min: o.durationMin,
      timezone: strefa,
      start_local: `${dzis}T${hh}:${mm}:00`,
      recurrence: null,
    });
  }

  const { data, error } = await supabase.from("blocks").insert(wiersze).select("id");
  if (error || !data) return { ok: false, message: BLAD_ZAPISU };

  if (przypiecia.length > 0) {
    const { error: bladProjektow } = await supabase.from("project_blocks").insert(przypiecia);
    if (bladProjektow) {
      await supabase.from("blocks").delete().in("id", wiersze.map((w) => w.id));
      return { ok: false, message: BLAD_ZAPISU };
    }
  }

  revalidatePath("/dzis");
  revalidatePath("/kalendarz");
  revalidatePath("/nauka");
  revalidatePath("/nauka/kursy");
  revalidatePath("/projekty");
  revalidatePath("/projekty/[id]", "page");
  return { ok: true, ids: data.map((b) => b.id) };
}
