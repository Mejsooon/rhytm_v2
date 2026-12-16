"use server";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { loadCalendar, loadCalendarProfile, minutesNow } from "@/features/calendar/load-calendar";
import { expandOccurrences } from "@/features/calendar/occurrences";
import { addDays } from "@/features/calendar/view-range";
import { loadRecipeCount } from "@/features/food/load-food";
import { mealOf, type Meal } from "@/features/food/model";
import { mapHabits } from "@/features/habits/load-habits";
import { archivedSince, currentStreak, scheduleOn, type Checks } from "@/features/habits/model";
import { describeSchedule, streakLabel } from "@/features/habits/text";
import { loadLearnCount } from "@/features/learn/load-learn";
import { BOOK_STATUS, COURSE_STATUS } from "@/features/learn/model";
import { loadModules } from "@/features/modules/load-modules";
import { withoutRemovedModules } from "@/features/modules/model";
import { loadSubscriptions, subsTotals } from "@/features/money/subscriptions";
import { formatMoney } from "@/features/pages/fields";
import { MOVED_PAGES } from "@/features/pages/catalog";
import { rowsForm } from "@/features/pages/rows-label";
import { loadProjectCount } from "@/features/projects/load-projects";
import { PROJECT_STATUS } from "@/features/projects/model";
import { plPlural, sportStatus } from "@/features/sport/model";
import { loadTripCount } from "@/features/travel/load-travel";
import { rangeText, whenText } from "@/features/travel/model";
import { createClient } from "@/lib/supabase/server";
import { formatClockTime } from "@/lib/time/timezones";

// Ctrl K przy pustym polu: dzisiejszy kontekst (bloki, treningi, nawyki z serią, książki, kursy i projekty w toku, najbliższe wyjazdy, przepisy, moduły, strony).
// Tylko dane zalogowanego użytkownika (RLS + jawny filtr user_id). Moduł Hasła nigdy nie jest czytany.

export type ContextGroup = {
  scope: "cal" | "sport" | "hab" | "learn" | "proj" | "travel" | "food" | "mod" | "page";
  title: "Kalendarz" | "Sport" | "Nawyki" | "Nauka" | "Projekty" | "Podróże" | "Odżywianie" | "Moduły" | "Strony";
  items: { title: string; meta: string; href: string }[];
};
export type ContextResult = { ok: true; groups: ContextGroup[] } | { ok: false; message: string };

const BLOKI = 5;
const SPORT = 3;
const NAWYKI = 5;
const NAUKA = 3;
const PROJEKTY = 3;
const WYJAZDY = 3;
const PRZEPISY = 3;
const DNI_ODHACZEN = 366;
const DNI_ODNOWIENIA = 7;
const RODZAJ: Record<string, string> = { run: "bieg", gym: "siłownia", other: "aktywność" };

export async function loadSearchContext(): Promise<ContextResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Zaloguj się ponownie." };

  try {
    const profil = await loadCalendarProfile(supabase, user.id);
    const dzis = todayIso(profil.timezone);
    const godzina = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, profil.clock);

    const [kalendarz, nawykiRes, wersjeRes, szablonyRes, stronyRes, subskrypcje, ksiazkiRes, kursyRes, wToku, projektyRes, zadaniaRes, ileProjektow, przepisyRes, ilePrzepisow, wyjazdyRes, ileWyjazdow] = await Promise.all([
      loadCalendar(supabase, user.id, { from: dzis, to: dzis }, profil, dzis, { wszystkieTreningi: true }),
      supabase.from("habits").select("*").eq("user_id", user.id).order("created_at", { ascending: true }),
      supabase.from("habit_schedules").select("*").eq("user_id", user.id).order("valid_from", { ascending: true }),
      supabase
        .from("workout_templates")
        .select("id, name, workout_template_items(count)")
        .eq("user_id", user.id)
        .order("name", { ascending: true })
        .limit(SPORT),
      // Strony użytkownika (bez systemowych: Hasła i Subskrypcje), z liczbą wierszy głównych
      supabase
        .from("pages")
        .select("id, title, is_system, template_key, page_blocks(page_rows(count))")
        .eq("user_id", user.id)
        .eq("is_system", false)
        .is("deleted_at", null)
        .is("page_blocks.deleted_at", null)
        .is("page_blocks.page_rows.deleted_at", null)
        .is("page_blocks.page_rows.parent_id", null)
        .order("position", { ascending: true }),
      // Błąd odczytu chowa tylko Pieniądze (nie wiadomo, czy są ukryte); null = moduł jeszcze nieotwarty
      loadSubscriptions(supabase, user.id, dzis, profil.timezone).catch(() => undefined),
      supabase
        .from("learn_books")
        .select("title, author")
        .eq("user_id", user.id)
        .eq("status", "now")
        .is("deleted_at", null)
        .order("title", { ascending: true })
        .limit(NAUKA),
      supabase
        .from("learn_courses")
        .select("id, title, platform")
        .eq("user_id", user.id)
        .eq("status", "active")
        .is("deleted_at", null)
        .order("title", { ascending: true })
        .limit(NAUKA),
      // Błąd odczytu Nauki chowa tylko jej pozycje i liczbę przy module
      loadLearnCount(supabase, user.id).catch(() => 0),
      supabase
        .from("projects")
        .select("id, title, project_areas(name)")
        .eq("user_id", user.id)
        .eq("status", "wip")
        .is("deleted_at", null)
        .order("title", { ascending: true })
        .limit(PROJEKTY),
      // Otwarte zadania projektów w toku, od najbliższego terminu
      supabase
        .from("project_tasks")
        .select("id, title, projects!inner(id, title)")
        .eq("user_id", user.id)
        .neq("status", "done")
        .is("deleted_at", null)
        .is("projects.deleted_at", null)
        .eq("projects.status", "wip")
        .order("due_on", { ascending: true, nullsFirst: false })
        .order("title", { ascending: true })
        .limit(PROJEKTY),
      loadProjectCount(supabase, user.id).catch((e) => {
        console.error("Ctrl K: nie udało się policzyć projektów", e);
        return 0;
      }),
      supabase
        .from("food_recipes")
        .select("id, name, meal, time_min")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .order("favorite", { ascending: false })
        .order("name", { ascending: true })
        .limit(PRZEPISY),
      loadRecipeCount(supabase, user.id).catch((e) => {
        console.error("Ctrl K: nie udało się policzyć przepisów", e);
        return 0;
      }),
      supabase
        .from("trips")
        .select("id, title, start_date, end_date")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .gte("end_date", dzis)
        .order("start_date", { ascending: true })
        .limit(WYJAZDY),
      loadTripCount(supabase, user.id, dzis).catch((e) => {
        console.error("Ctrl K: nie udało się policzyć wyjazdów", e);
        return 0;
      }),
    ]);
    // Błąd Projektów chowa tylko ich pozycje
    for (const w of [projektyRes, zadaniaRes]) if (w.error) console.error("Ctrl K: nie udało się wczytać Projektów", w.error);
    // Tak samo błąd Odżywiania
    if (przepisyRes.error) console.error("Ctrl K: nie udało się wczytać przepisów", przepisyRes.error);
    if (wyjazdyRes.error) console.error("Ctrl K: nie udało się wczytać wyjazdów", wyjazdyRes.error);
    if ([nawykiRes, wersjeRes, szablonyRes, stronyRes].some((w) => w.error)) {
      return { ok: false, message: "Nie udało się wczytać kontekstu." };
    }

    const groups: ContextGroup[] = [];

    // ---------- Kalendarz: dzisiejsze bloki ----------
    const kategorie = new Map(kalendarz.categories.map((k) => [k.id, k.name]));
    const bloki = expandOccurrences(kalendarz.blocks, kalendarz.exceptions, dzis, dzis)
      .sort((a, b) => a.startMin - b.startMin)
      .slice(0, BLOKI)
      .map((o) => {
        const kategoria = o.categoryId ? kategorie.get(o.categoryId) : undefined;
        return {
          title: o.title,
          meta: `dziś ${godzina(o.startMin)}–${godzina((o.startMin + o.durationMin) % 1440)}${kategoria ? ` · ${kategoria}` : ""}`,
          href: `/kalendarz?widok=dzien&data=${dzis}`,
        };
      });
    if (bloki.length > 0) groups.push({ scope: "cal", title: "Kalendarz", items: bloki });

    // ---------- Sport: dzisiejsze treningi, potem szablony siłowni ----------
    const zegar = { today: dzis, nowMin: minutesNow(profil.timezone) };
    const sport = kalendarz.sport
      .filter((s) => s.date === dzis && sportStatus(s, zegar) !== "missed")
      .map((s) => ({
        title: s.title,
        meta: `dziś ${godzina(s.startMin)} · ${RODZAJ[s.kind]}`,
        href: !s.sessionId
          ? `/sport/szablony/${s.templateId}`
          : s.kind === "run"
            ? `/sport?miesiac=${dzis.slice(0, 7)}&bieg=${s.sessionId}`
            : s.kind === "other"
              ? `/sport?miesiac=${dzis.slice(0, 7)}&wybrany=s:${s.sessionId}`
              : `/sport/trening/${s.sessionId}`,
      }));
    for (const t of szablonyRes.data ?? []) {
      const ile = t.workout_template_items?.[0]?.count ?? 0;
      const forma = rowsForm(ile);
      sport.push({
        title: `Szablon ${t.name}`,
        meta: `siłownia · ${ile} ${forma === "one" ? "ćwiczenie" : forma === "few" ? "ćwiczenia" : "ćwiczeń"}`,
        href: `/sport/szablony/${t.id}`,
      });
    }
    if (sport.length > 0) groups.push({ scope: "sport", title: "Sport", items: sport.slice(0, SPORT) });

    // ---------- Nawyki: aktywne, malejąco po serii ----------
    const aktywne = mapHabits(nawykiRes.data ?? [], wersjeRes.data ?? []).filter((h) => archivedSince(h, dzis) === null);
    if (aktywne.length > 0) {
      // PostgREST obcina odpowiedź do 1000 wierszy: czytamy stronami
      const historia: { habit_id: string; date: IsoDate }[] = [];
      for (let od = 0; ; od += 1000) {
        const { data, error } = await supabase
          .from("habit_checks")
          .select("habit_id, date")
          .eq("user_id", user.id)
          .in("habit_id", aktywne.map((h) => h.id))
          .gte("date", addDays(dzis, -DNI_ODHACZEN))
          .lte("date", dzis)
          .order("date", { ascending: true })
          .order("habit_id", { ascending: true })
          .range(od, od + 999);
        if (error) return { ok: false, message: "Nie udało się wczytać kontekstu." };
        historia.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }
      const odhaczenia: Checks = new Map();
      for (const c of historia) {
        const daty = odhaczenia.get(c.habit_id) ?? new Set<IsoDate>();
        daty.add(c.date);
        odhaczenia.set(c.habit_id, daty);
      }
      const nawyki = aktywne
        .map((h) => ({ h, seria: currentStreak(h, odhaczenia, dzis, profil.weekStart) }))
        // tygodnie liczymy jak 7 dni, żeby porównać serie obu rodzajów
        .sort((a, b) => b.seria.value * (b.seria.unit === "weeks" ? 7 : 1) - a.seria.value * (a.seria.unit === "weeks" ? 7 : 1))
        .slice(0, NAWYKI)
        .map(({ h, seria }) => {
          const wersja = scheduleOn(h, dzis);
          return {
            title: h.name,
            meta: `${wersja ? `${describeSchedule(wersja)} · ` : ""}seria ${streakLabel(seria)}`,
            href: `/nawyki/${h.id}`,
          };
        });
      groups.push({ scope: "hab", title: "Nawyki", items: nawyki });
    }

    // ---------- Nauka: czytane książki i kursy w trakcie ----------
    const nauka = [
      ...(ksiazkiRes.data ?? []).map((k) => ({
        title: k.title,
        meta: [k.author, BOOK_STATUS.now.label].filter(Boolean).join(" · "),
        href: "/nauka",
      })),
      ...(kursyRes.data ?? []).map((k) => ({
        title: k.title,
        meta: `${k.platform} · ${COURSE_STATUS.active}`,
        href: `/nauka/kursy?kurs=${k.id}`,
      })),
    ];
    if (nauka.length > 0) groups.push({ scope: "learn", title: "Nauka", items: nauka });

    // ---------- Projekty: w toku i ich najbliższe otwarte zadania ----------
    const projekty = [
      ...(projektyRes.data ?? []).map((p) => ({
        title: p.title,
        meta: `${p.project_areas.name} · ${PROJECT_STATUS.wip}`,
        href: `/projekty/${p.id}`,
      })),
      ...(zadaniaRes.data ?? []).map((z) => ({
        title: z.title,
        meta: `zadanie · ${z.projects.title}`,
        href: `/projekty/${z.projects.id}?zadanie=${z.id}`,
      })),
    ];
    if (projekty.length > 0) groups.push({ scope: "proj", title: "Projekty", items: projekty });

    // ---------- Podróże: najbliższe wyjazdy ----------
    const wyjazdy = (wyjazdyRes.data ?? []).map((w) => ({
      title: w.title,
      meta: `${rangeText(w.start_date, w.end_date, true)} · ${whenText({ start: w.start_date, end: w.end_date }, dzis)}`,
      href: `/podroze/${w.id}`,
    }));
    if (wyjazdy.length > 0) groups.push({ scope: "travel", title: "Podróże", items: wyjazdy });

    // ---------- Odżywianie: ulubione przepisy, potem reszta ----------
    const przepisy = (przepisyRes.data ?? []).map((p) => ({
      title: p.name,
      meta: `${mealOf(p.meal as Meal).label} · ${p.time_min} min`,
      href: `/odzywianie/przepisy?przepis=${p.id}`,
    }));
    if (przepisy.length > 0) groups.push({ scope: "food", title: "Odżywianie", items: przepisy });

    // ---------- Moduły: Pieniądze z najbliższym odnowieniem, Nauka, Projekty, Podróże, Odżywianie; strony użytkownika osobno ----------
    const moduly: ContextGroup["items"] = [];
    if (subskrypcje !== undefined && !subskrypcje?.hidden) {
      const suma = subsTotals(subskrypcje?.subs ?? []);
      const n = suma.active;
      const forma = rowsForm(n);
      moduly.push({
        title: "Pieniądze",
        meta:
          n === 0
            ? "moduł"
            : `${n} ${forma === "one" ? "aktywna subskrypcja" : forma === "few" ? "aktywne subskrypcje" : "aktywnych subskrypcji"} · ${formatMoney(suma.monthly / 100)} ${profil.currency} / mies.`,
        href: "/pieniadze",
      });
      const nast = suma.next;
      if (nast && nast.days !== null && nast.days <= DNI_ODNOWIENIA) {
        moduly.push({
          title: nast.name,
          meta: `Subskrypcje · ${formatMoney((nast.price ?? 0) / 100)} ${profil.currency} · odnowienie ${nast.days === 0 ? "dziś" : nast.days === 1 ? "jutro" : `za ${nast.days} dni`}`,
          href: "/pieniadze/subskrypcje",
        });
      }
    }
    moduly.push({ title: "Nauka", meta: wToku > 0 ? `${wToku} w toku` : "moduł", href: "/nauka" });
    moduly.push({
      title: "Projekty",
      meta: ileProjektow > 0 ? plPlural(ileProjektow, "projekt", "projekty", "projektów") : "moduł",
      href: "/projekty",
    });
    moduly.push({
      title: "Podróże",
      meta: ileWyjazdow > 0 ? plPlural(ileWyjazdow, "nadchodzący", "nadchodzące", "nadchodzących") : "moduł",
      href: "/podroze",
    });
    moduly.push({
      title: "Odżywianie",
      meta: ilePrzepisow > 0 ? plPlural(ilePrzepisow, "przepis", "przepisy", "przepisów") : "moduł",
      href: "/odzywianie",
    });
    const strony: ContextGroup["items"] = [];
    // Strona systemowa odrzucana jeszcze raz po stronie serwera aplikacji (obrona w głąb); dawne strony Książek i Projektów mają własne moduły
    for (const s of (stronyRes.data ?? []).filter((s) => !s.is_system && s.template_key !== "passwords" && !MOVED_PAGES[s.template_key ?? ""])) {
      const n = (s.page_blocks ?? []).reduce((suma, b) => suma + (b.page_rows ?? []).reduce((m, r) => m + (r.count ?? 0), 0), 0);
      const forma = rowsForm(n);
      strony.push({
        title: s.title.trim() === "" ? "Nowa strona" : s.title,
        meta: `${n} ${forma === "one" ? "pozycja" : forma === "few" ? "pozycje" : "pozycji"}`,
        href: `/strony/${s.id}`,
      });
    }
    if (moduly.length > 0) groups.push({ scope: "mod", title: "Moduły", items: moduly });
    if (strony.length > 0) groups.push({ scope: "page", title: "Strony", items: strony });

    return { ok: true, groups: withoutRemovedModules(groups, await loadModules(supabase, user.id)) };
  } catch {
    return { ok: false, message: "Nie udało się wczytać kontekstu." };
  }
}
