"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { Database, Json } from "@/types/database";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";
import { safeTimezone } from "@/lib/time/timezones";
import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import type { Busy } from "@/features/today/slots-model";
import { sportStatus } from "@/features/sport/model";
import { loadCalendar, loadCalendarProfile, minutesNow } from "./load-calendar";
import { addDays } from "./view-range";
import { loadOccurrence } from "./load-occurrence";
import { planScopeChange, type BlockPatch, type Scope } from "./scope";
import { changeOccurrenceSchema, createBlockSchema, isoDateSchema } from "./schemas";
import { normalizeSeriesStart } from "./series-start";
import { expandOccurrences, type Recurrence } from "./occurrences";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
const ZLY_PROJEKT = "Wybierz inny projekt.";
const BLAD_UNTIL = "Koniec powtarzania nie może być przed początkiem.";

// 480 → "08:00:00"
function godzinaZMinut(minuty: number): string {
  const hh = String(Math.floor(minuty / 60)).padStart(2, "0");
  const mm = String(minuty % 60).padStart(2, "0");
  return `${hh}:${mm}:00`;
}

// Tworzy blok (jednorazowy albo serię). Zadania trafiają do pierwszego wystąpienia.
export async function createBlock(input: {
  title: string;
  categoryId: string | null;
  date: IsoDate;
  startMin: number;
  durationMin: number;
  recurrence: Recurrence | null;
  note: string;
  remind: boolean;
  tasks?: string[];
  project?: { id: string; origin: "project" | "calendar" } | null;
}): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = createBlockSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU,
    };
  }
  const dane = parsed.data;

  // Kategoria musi istnieć (RLS ukrywa cudze) i nie może być systemowa
  if (dane.categoryId !== null) {
    const { data: kategoria } = await supabase
      .from("categories")
      .select("id, is_system")
      .eq("id", dane.categoryId)
      .maybeSingle();
    if (!kategoria || kategoria.is_system) {
      return { ok: false, message: "Wybierz inną kategorię." };
    }
  }

  // Nowy blok przypinamy tylko do własnego, żywego projektu w toku albo planowanego (RLS ukrywa cudze)
  if (dane.project) {
    const { data: projekt, error } = await supabase
      .from("projects")
      .select("id")
      .eq("id", dane.project.id)
      .is("deleted_at", null)
      .in("status", ["wip", "plan"])
      .maybeSingle();
    if (error) return { ok: false, message: BLAD_ZAPISU };
    if (!projekt) return { ok: false, message: ZLY_PROJEKT };
  }

  const { data: profil } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("user_id", user.id)
    .maybeSingle();
  const strefa = safeTimezone(profil?.timezone);

  // Seria nie może zaczynać się w dniu, który do niej nie należy
  const dataStartu = normalizeSeriesStart(dane.date, dane.recurrence);

  const { data: blok, error } = await supabase
    .from("blocks")
    .insert({
      user_id: user.id,
      title: dane.title,
      category_id: dane.categoryId,
      note: dane.note,
      start_local: `${dataStartu}T${godzinaZMinut(dane.startMin)}`,
      duration_min: dane.durationMin,
      timezone: strefa,
      recurrence: dane.recurrence as Json | null,
      remind: dane.remind,
    })
    .select("id")
    .single();
  if (error || !blok) return { ok: false, message: BLAD_ZAPISU };

  if (dane.project) {
    const { error: blad } = await supabase.rpc("set_block_project", {
      p_block: blok.id,
      p_project: dane.project.id,
      p_origin: dane.project.origin,
    });
    if (blad) {
      // Nie zostawiamy bloku bez projektu, o który prosił użytkownik
      await supabase.from("blocks").delete().eq("id", blok.id);
      return { ok: false, message: BLAD_ZAPISU };
    }
  }

  if (dane.tasks && dane.tasks.length > 0) {
    const { error: blad } = await supabase.from("tasks").insert(
      dane.tasks.map((tytul, i) => ({
        user_id: user.id,
        title: tytul,
        block_id: blok.id,
        occurrence_date: dataStartu,
        due_date: dataStartu,
        position: i,
      })),
    );
    if (blad) {
      // Nie zostawiamy bloku bez zadań, o które prosił użytkownik
      await supabase.from("blocks").delete().eq("id", blok.id);
      return { ok: false, message: BLAD_ZAPISU };
    }
  }

  revalidatePath("/kalendarz");
  revalidatePath("/dzis");
  revalidatePath("/nawyki");
  revalidatePath("/nauka");
  revalidatePath("/nauka/kursy");
  revalidatePath("/projekty");
  revalidatePath("/projekty/[id]", "page");
  return { ok: true, id: blok.id };
}

// Zmienia albo usuwa wystąpienie bloku w wybranym zakresie. `date` to ORYGINALNA data wystąpienia.
// W wyniku `id` nowej serii po podziale i `date`, gdy to wystąpienie ma teraz inną oryginalną datę.
export async function changeOccurrence(input: {
  blockId: string;
  date: IsoDate;
  scope: Scope;
  patch?: BlockPatch;
  delete?: boolean;
  discard?: boolean;
}): Promise<ActionResult & { date?: IsoDate }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  const parsed = changeOccurrenceSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? BLAD_ZAPISU,
    };
  }
  const dane = parsed.data;
  const patch: BlockPatch = dane.patch ?? {};

  const wczytane = await loadOccurrence(supabase, dane.blockId, dane.date);
  if (!wczytane) {
    return { ok: false, message: "Nie znaleziono tego wystąpienia." };
  }
  const { block, occurrence } = wczytane;

  // Nowa kategoria: musi być własna i nie systemowa
  if (patch.categoryId) {
    const { data: kategoria } = await supabase
      .from("categories")
      .select("id, is_system")
      .eq("id", patch.categoryId)
      .maybeSingle();
    if (!kategoria || kategoria.is_system) {
      return { ok: false, message: "Wybierz inną kategorię." };
    }
  }

  // Nowy projekt: własny i spoza Kosza. Stan dowolny, bo „Cofnij” może oddać też wstrzymany albo zakończony.
  if (patch.project) {
    const { data: projekt, error } = await supabase
      .from("projects")
      .select("id")
      .eq("id", patch.project.id)
      .is("deleted_at", null)
      .maybeSingle();
    if (error) return { ok: false, message: BLAD_ZAPISU };
    if (!projekt) return { ok: false, message: ZLY_PROJEKT };
  }

  // Wyjątki nie mają ograniczenia w bazie, więc pilnujemy północy tutaj (przed planowaniem).
  // Dla "tylko to" liczy się wystąpienie, dla pozostałych zakresów — sam blok.
  if (dane.delete !== true) {
    const minutyBloku =
      Number(block.start_local.slice(11, 13)) * 60 +
      Number(block.start_local.slice(14, 16));
    const bazowyStart =
      dane.scope === "this" ? occurrence.startMin : minutyBloku;
    const bazowyCzas =
      dane.scope === "this" ? occurrence.durationMin : block.duration_min;
    const wynikowyStart = patch.startMin ?? bazowyStart;
    const wynikowyCzas = patch.durationMin ?? bazowyCzas;
    if (wynikowyStart + wynikowyCzas > 1440) {
      return { ok: false, message: "Blok nie może przechodzić przez północ." };
    }
  }

  const plan = planScopeChange({
    block,
    occurrence,
    scope: dane.scope,
    patch,
    delete: dane.delete,
  });

  if (plan.kind === "reject") {
    return { ok: false, message: plan.message };
  }

  if (plan.kind === "upsertException") {
    const { error } = await supabase
      .from("block_exceptions")
      .upsert(plan.row, { onConflict: "block_id,occurrence_date" });
    if (error) return { ok: false, message: BLAD_ZAPISU };

    // Termin zadań wystąpienia idzie za wystąpieniem: przeniesione na inny dzień — nowy dzień,
    // przeniesione z powrotem — znowu oryginalny. Dzięki temu zadania są w tygodniu, w którym widać blok.
    const nowyDzien = (
      plan.row.new_start_local ?? plan.row.occurrence_date
    ).slice(0, 10);
    const { error: bladZadan } = await supabase
      .from("tasks")
      .update({ due_date: nowyDzien })
      .eq("block_id", plan.row.block_id)
      .eq("occurrence_date", plan.row.occurrence_date);
    if (bladZadan) return { ok: false, message: BLAD_ZAPISU };
  }

  if (plan.kind === "deleteException") {
    const { error } = await supabase
      .from("block_exceptions")
      .delete()
      .eq("block_id", block.id)
      .eq("occurrence_date", plan.date);
    if (error) return { ok: false, message: BLAD_ZAPISU };

    // Zadania wracają na oryginalny dzień wystąpienia (jak przy przeniesieniu z powrotem)
    const { error: bladZadan } = await supabase
      .from("tasks")
      .update({ due_date: plan.date })
      .eq("block_id", block.id)
      .eq("occurrence_date", plan.date);
    if (bladZadan) return { ok: false, message: BLAD_ZAPISU };
  }

  if (plan.kind === "deleteBlock") {
    // Do Kosza z zadaniami, statusami i powiązaniami; cofnięte dodanie znika od razu (zadania usuwa klucz obcy)
    if (dane.discard) {
      const { data: usuniete, error } = await supabase.from("blocks").delete().eq("id", block.id).select("id");
      if (error || !usuniete || usuniete.length === 0) return { ok: false, message: BLAD_ZAPISU };
    } else {
      const { error } = await supabase.rpc("trash_block", { p_id: block.id });
      if (error) return { ok: false, message: BLAD_ZAPISU };
      revalidatePath("/ustawienia/kosz");
    }
  }

  // Seria podzielona od tego dnia: id nowego bloku wraca w wyniku
  let noweId: string | null = null;
  let nowaData: IsoDate = dane.date;
  if (plan.kind === "split") {
    // Nowe powtarzanie musi obejmować dzień, od którego dzielimy serię
    const noweRec = patch.recurrence;
    if (
      !plan.delete &&
      noweRec?.until !== undefined &&
      noweRec.until < plan.from
    ) {
      return { ok: false, message: BLAD_UNTIL };
    }
    if (
      !plan.delete &&
      noweRec &&
      normalizeSeriesStart(plan.from, noweRec) !== plan.from
    ) {
      return {
        ok: false,
        message: "Nowe powtarzanie musi obejmować ten dzień.",
      };
    }
    const { data, error } = await supabase.rpc("split_block_series", {
      p_block_id: block.id,
      p_from: plan.from,
      p_patch: plan.patch as Json,
      p_delete: plan.delete,
    });
    if (error) return { ok: false, message: BLAD_ZAPISU };
    noweId = data;
    nowaData = patch.date ?? dane.date;

    // Statusy wystąpień od dnia podziału idą do nowej serii. Błąd ignorujemy:
    // status jest drugorzędny wobec zmiany w kalendarzu.
    if (noweId) {
      await supabase
        .from("block_statuses")
        .update({ block_id: noweId })
        .eq("block_id", block.id)
        .gte("occurrence_date", plan.from);
    }
  }

  if (plan.kind === "deleteTasksAndCancel") {
    // Najpierw odwołanie, potem zadania: gdy drugi zapis padnie, zostają ukryte zadania,
    // a nie żywe wystąpienie z utraconą listą
    const { error: blad1 } = await supabase.from("block_exceptions").upsert(
      {
        block_id: block.id,
        user_id: block.user_id,
        occurrence_date: plan.date,
        kind: "cancelled",
      },
      { onConflict: "block_id,occurrence_date" },
    );
    if (blad1) return { ok: false, message: BLAD_ZAPISU };

    const { error: blad2 } = await supabase
      .from("tasks")
      .delete()
      .eq("block_id", block.id)
      .eq("occurrence_date", plan.date);
    if (blad2) return { ok: false, message: BLAD_ZAPISU };
  }

  if (plan.kind === "updateBlock") {
    const p = plan.patch;
    const dataBloku = block.start_local.slice(0, 10);
    const minutyBloku =
      Number(block.start_local.slice(11, 13)) * 60 +
      Number(block.start_local.slice(14, 16));

    const nowyStart = p.startMin ?? minutyBloku;

    const zmiany: Database["public"]["Tables"]["blocks"]["Update"] = {
      updated_at: new Date().toISOString(),
    };
    if (p.title !== undefined) zmiany.title = p.title;
    if (p.categoryId !== undefined) zmiany.category_id = p.categoryId;
    if (p.note !== undefined) zmiany.note = p.note;
    if (p.remind !== undefined) zmiany.remind = p.remind;
    if (p.durationMin !== undefined) zmiany.duration_min = p.durationMin;
    if (p.recurrence !== undefined)
      zmiany.recurrence = p.recurrence as Json | null;

    // Start zmieniamy, gdy ruszył dzień, godzina albo powtarzalność
    const rec =
      p.recurrence !== undefined
        ? p.recurrence
        : (block.recurrence as Recurrence | null);
    let dataStartu = dataBloku;
    if (
      p.date !== undefined ||
      p.startMin !== undefined ||
      p.recurrence !== undefined
    ) {
      // Seria nie może zaczynać się w dniu, który do niej nie należy („duch” na starcie)
      dataStartu = normalizeSeriesStart(p.date ?? dataBloku, rec);
      zmiany.start_local = `${dataStartu}T${godzinaZMinut(nowyStart)}`;
    }
    if (rec?.until !== undefined && rec.until < dataStartu) {
      return { ok: false, message: BLAD_UNTIL };
    }

    // Projekt przed blokiem: po błędzie ponowienie nie może przesunąć serii drugi raz
    if (p.project !== undefined) {
      const { error: bladProjektu } = await supabase.rpc("set_block_project", {
        p_block: block.id,
        p_project: p.project?.id ?? null,
        p_origin: p.project?.origin ?? null,
      });
      if (bladProjektu) return { ok: false, message: BLAD_ZAPISU };
    }

    const { data: zmienione, error } = await supabase
      .from("blocks")
      .update(zmiany)
      .eq("id", block.id)
      .select("id");
    if (error || !zmienione || zmienione.length === 0) {
      return { ok: false, message: BLAD_ZAPISU };
    }

    // Gdzie jest teraz edytowane wystąpienie: seria przesuwa się o tyle dni, o ile jej początek, a dzień spoza nowego
    // wzoru przechodzi na najbliższy, który do niego należy
    if (rec === null) nowaData = dataStartu;
    else {
      const przesunieta = addDays(dane.date, Math.round((Date.parse(p.date ?? dataBloku) - Date.parse(dataBloku)) / 86_400_000));
      const seria = { ...block, start_local: zmiany.start_local ?? block.start_local, recurrence: rec as Json };
      nowaData = expandOccurrences([seria], [], przesunieta, addDays(przesunieta, 7))[0]?.key.slice(-10) ?? przesunieta;
    }

    // Zadania z datami, które nie są już wystąpieniami zmienionej serii, są usuwane
    // (zadanie nie istnieje poza blokiem).
    if (zmiany.start_local !== undefined || zmiany.recurrence !== undefined) {
      const { data: zadania } = await supabase
        .from("tasks")
        .select("id, occurrence_date")
        .eq("block_id", block.id);
      const przypiete = zadania ?? [];
      // Blok jednorazowy przesunięty na inny dzień: zadania idą z nim
      const przesunietyJednorazowy =
        block.recurrence === null &&
        zmiany.recurrence === undefined &&
        dataStartu !== dataBloku;
      if (przesunietyJednorazowy) {
        // Status idzie za blokiem pod nową datę. Błąd ignorujemy:
        // status jest drugorzędny wobec zmiany w kalendarzu.
        await supabase
          .from("block_statuses")
          .update({ occurrence_date: dataStartu })
          .eq("block_id", block.id)
          .eq("occurrence_date", dataBloku);
        if (przypiete.length > 0) {
          const { error: bladPrzesuniecia } = await supabase
            .from("tasks")
            .update({ occurrence_date: dataStartu, due_date: dataStartu })
            .eq("block_id", block.id);
          if (bladPrzesuniecia) return { ok: false, message: BLAD_ZAPISU };
        }
      } else if (przypiete.length > 0) {
        const daty = przypiete.map((z) => z.occurrence_date).sort();
        const nowyBlok = {
          ...block,
          start_local: zmiany.start_local ?? block.start_local,
          recurrence:
            zmiany.recurrence === undefined
              ? block.recurrence
              : zmiany.recurrence,
        };
        const dniSerii = new Set(
          expandOccurrences([nowyBlok], [], daty[0], daty[daty.length - 1]).map(
            (o) => o.key.slice(-10),
          ),
        );
        const doUsuniecia = przypiete
          .filter((z) => !dniSerii.has(z.occurrence_date))
          .map((z) => z.id);
        if (doUsuniecia.length > 0) {
          const { error: bladUsuniecia } = await supabase
            .from("tasks")
            .delete()
            .in("id", doUsuniecia);
          if (bladUsuniecia) return { ok: false, message: BLAD_ZAPISU };
        }
      }

      // Seria zamieniona w blok jednorazowy: kasujemy WSZYSTKIE wyjątki (jak split w SQL),
      // bo odwołanie z dnia bloku by go ukryło, a zmiana nadpisałaby jego godzinę i tytuł
      const jednorazowy = zmiany.recurrence === null;
      if (jednorazowy) {
        const { error: bladWyjatkow } = await supabase
          .from("block_exceptions")
          .delete()
          .eq("block_id", block.id);
        if (bladWyjatkow) return { ok: false, message: BLAD_ZAPISU };
      }

      // Wyjątki z dni, które nie należą już do serii (np. po przesunięciu na inny dzień tygodnia),
      // kasujemy — i odwołane, i zmienione — żeby nie wróciły przy kolejnej zmianie serii
      const { data: wyjatki } = await supabase
        .from("block_exceptions")
        .select("occurrence_date")
        .eq("block_id", block.id);
      if (!jednorazowy && wyjatki && wyjatki.length > 0) {
        const daty = wyjatki.map((w) => w.occurrence_date).sort();
        const nowyBlok = {
          ...block,
          start_local: zmiany.start_local ?? block.start_local,
          recurrence:
            zmiany.recurrence === undefined
              ? block.recurrence
              : zmiany.recurrence,
        };
        const dniSerii = new Set(
          expandOccurrences([nowyBlok], [], daty[0], daty[daty.length - 1]).map(
            (o) => o.key.slice(-10),
          ),
        );
        const sieroty = daty.filter((d) => !dniSerii.has(d));
        if (sieroty.length > 0) {
          const { error: bladWyjatkow } = await supabase
            .from("block_exceptions")
            .delete()
            .eq("block_id", block.id)
            .in("occurrence_date", sieroty);
          if (bladWyjatkow) return { ok: false, message: BLAD_ZAPISU };
        }
      }
    }
  }

  revalidatePath("/kalendarz");
  revalidatePath("/dzis");
  revalidatePath("/nawyki");
  revalidatePath("/nauka");
  revalidatePath("/nauka/kursy");
  revalidatePath("/projekty");
  revalidatePath("/projekty/[id]", "page");
  return { ok: true, ...(noweId && { id: noweId }), ...(nowaData !== dane.date && { date: nowaData }) };
}

// Zajęte terminy dla okna „Zostaw albo przenieś” z kalendarza: jak na Dziś — wszystkie wystąpienia
// (bez filtra kategorii) i treningi od dziś do dziś+6 w strefie profilu, bez przenoszonego wystąpienia albo treningu.
// Z `day` (okno planu treningu) tylko ten dzień i sąsiednie, bo blok może przechodzić przez północ.
export async function loadMoveBusy(
  excludeKey: string | null,
  day?: IsoDate,
): Promise<{ ok: true; busy: (Busy & { title: string })[] } | { ok: false }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");
  if ((excludeKey !== null && typeof excludeKey !== "string") || (day !== undefined && !isoDateSchema.safeParse(day).success))
    return { ok: false };
  try {
    const profil = await loadCalendarProfile(supabase, user.id);
    const dzis = todayIso(profil.timezone);
    const nowMin = minutesNow(profil.timezone);
    const od = day ? addDays(day, -1) : dzis;
    const koniec = addDays(day ?? dzis, day ? 1 : 6);
    const dane = await loadCalendar(supabase, user.id, { from: od, to: koniec }, profil, dzis, {
      wszystkieTreningi: true,
    });
    return {
      ok: true,
      busy: [
        ...expandOccurrences(dane.blocks, dane.exceptions, od, koniec)
          .filter((o) => o.key !== excludeKey)
          .map((o) => ({ title: o.title, day: o.date, startMin: o.startMin, endMin: o.startMin + o.durationMin })),
        // Niezrobiony trening nie zajmuje terminu
        ...dane.sport
          .filter((i) => sportStatus(i, { today: dzis, nowMin }) !== "missed" && i.key !== excludeKey)
          .map((i) => ({ title: i.title, day: i.date, startMin: i.startMin, endMin: i.startMin + i.durationMin })),
      ],
    };
  } catch {
    return { ok: false };
  }
}
