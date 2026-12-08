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
import { idSchema, isoDateSchema } from "@/features/calendar/schemas";
import type { MissReason } from "./status-model";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
const NA_KLUCZU = { onConflict: "block_id,occurrence_date" };

const powod = z.enum(["no_time", "tired", "unexpected", "forgot"]).nullable().optional();
const termin = z.object({ date: isoDateSchema, startMin: z.number().int().min(0).max(1439) });

const setBlockStatusSchema = z
  .object({
    blockId: idSchema,
    date: isoDateSchema,
    status: z.enum(["done", "missed"]).nullable(),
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
export async function setBlockStatus(input: {
  blockId: string;
  date: IsoDate;
  status: "done" | "missed" | null;
  reason?: MissReason | null;
}): Promise<ActionResult> {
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
  const dzis = todayIso(strefa);
  // Dzień i start wystąpienia po ewentualnym przesunięciu
  if (occurrence.date > dzis || (occurrence.date === dzis && minutesNow(strefa) < occurrence.startMin)) {
    return { ok: false, message: "Ten blok jeszcze się nie zaczął." };
  }

  const { error } = await supabase.from("block_statuses").upsert(
    {
      block_id: dane.blockId,
      user_id: user.id,
      occurrence_date: dane.date,
      status: dane.status,
      reason: dane.status === "missed" ? (dane.reason ?? null) : null,
      decided_at: dane.status === null ? null : new Date().toISOString(),
    },
    NA_KLUCZU,
  );
  if (error) return { ok: false, message: BLAD_ZAPISU };

  revalidatePath("/dzis");
  revalidatePath("/kalendarz");
  return { ok: true };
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
  const dzis = todayIso(strefa);
  if (dane.to.date < dzis || (dane.to.date === dzis && dane.to.startMin < minutesNow(strefa))) {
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
  return { ok: true };
}
