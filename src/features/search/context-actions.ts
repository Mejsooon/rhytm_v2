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

// Today's context for Ctrl K with an empty field. Only data of the signed-in user (RLS plus an explicit user_id
// filter). The passwords module is never read.

export type ContextGroup = {
  scope: "cal" | "sport" | "hab" | "learn" | "proj" | "travel" | "food" | "mod" | "page";
  title: "Kalendarz" | "Sport" | "Nawyki" | "Nauka" | "Projekty" | "Podróże" | "Odżywianie" | "Moduły" | "Strony";
  items: { title: string; meta: string; href: string }[];
};
export type ContextResult = { ok: true; groups: ContextGroup[] } | { ok: false; message: string };

const BLOCK_LIMIT = 5;
const SPORT_LIMIT = 3;
const HABIT_LIMIT = 5;
const LEARN_LIMIT = 3;
const PROJECT_LIMIT = 3;
const TRIP_LIMIT = 3;
const RECIPE_LIMIT = 3;
const CHECK_DAYS = 366;
const RENEWAL_DAYS = 7;
const KIND_LABELS: Record<string, string> = { run: "bieg", gym: "siłownia", other: "aktywność" };

export async function loadSearchContext(): Promise<ContextResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Zaloguj się ponownie." };

  try {
    const profile = await loadCalendarProfile(supabase, user.id);
    const today = todayIso(profile.timezone);
    const formatTime = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, profile.clock);

    const [calendar, habitsRes, schedulesRes, templatesRes, pagesRes, subscriptions, booksRes, coursesRes, learnCount, projectsRes, tasksRes, projectCount, recipesRes, recipeCount, tripsRes, tripCount] = await Promise.all([
      loadCalendar(supabase, user.id, { from: today, to: today }, profile, today, { allWorkouts: true }),
      supabase.from("habits").select("*").eq("user_id", user.id).order("created_at", { ascending: true }),
      supabase.from("habit_schedules").select("*").eq("user_id", user.id).order("valid_from", { ascending: true }),
      supabase
        .from("workout_templates")
        .select("id, name, workout_template_items(count)")
        .eq("user_id", user.id)
        .order("name", { ascending: true })
        .limit(SPORT_LIMIT),
      // The user's pages (without the system ones) with the number of top-level rows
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
      // A read error hides only money (it is unknown whether it is hidden); null = the module was never opened
      loadSubscriptions(supabase, user.id, today, profile.timezone).catch(() => undefined),
      supabase
        .from("learn_books")
        .select("title, author")
        .eq("user_id", user.id)
        .eq("status", "now")
        .is("deleted_at", null)
        .order("title", { ascending: true })
        .limit(LEARN_LIMIT),
      supabase
        .from("learn_courses")
        .select("id, title, platform")
        .eq("user_id", user.id)
        .eq("status", "active")
        .is("deleted_at", null)
        .order("title", { ascending: true })
        .limit(LEARN_LIMIT),
      // A read error of learning hides only its items and the number next to the module
      loadLearnCount(supabase, user.id).catch(() => 0),
      supabase
        .from("projects")
        .select("id, title, project_areas(name)")
        .eq("user_id", user.id)
        .eq("status", "wip")
        .is("deleted_at", null)
        .order("title", { ascending: true })
        .limit(PROJECT_LIMIT),
      // Open tasks of projects in progress, nearest deadline first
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
        .limit(PROJECT_LIMIT),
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
        .limit(RECIPE_LIMIT),
      loadRecipeCount(supabase, user.id).catch((e) => {
        console.error("Ctrl K: nie udało się policzyć przepisów", e);
        return 0;
      }),
      supabase
        .from("trips")
        .select("id, title, start_date, end_date")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .gte("end_date", today)
        .order("start_date", { ascending: true })
        .limit(TRIP_LIMIT),
      loadTripCount(supabase, user.id, today).catch((e) => {
        console.error("Ctrl K: nie udało się policzyć wyjazdów", e);
        return 0;
      }),
    ]);
    // Errors of projects, food and travel hide only their own items
    for (const r of [projectsRes, tasksRes]) if (r.error) console.error("Ctrl K: nie udało się wczytać Projektów", r.error);
    if (recipesRes.error) console.error("Ctrl K: nie udało się wczytać przepisów", recipesRes.error);
    if (tripsRes.error) console.error("Ctrl K: nie udało się wczytać wyjazdów", tripsRes.error);
    if ([habitsRes, schedulesRes, templatesRes, pagesRes].some((r) => r.error)) {
      return { ok: false, message: "Nie udało się wczytać kontekstu." };
    }

    const groups: ContextGroup[] = [];

    const categories = new Map(calendar.categories.map((c) => [c.id, c.name]));
    const blocks = expandOccurrences(calendar.blocks, calendar.exceptions, today, today)
      .sort((a, b) => a.startMin - b.startMin)
      .slice(0, BLOCK_LIMIT)
      .map((o) => {
        const category = o.categoryId ? categories.get(o.categoryId) : undefined;
        return {
          title: o.title,
          meta: `dziś ${formatTime(o.startMin)}–${formatTime((o.startMin + o.durationMin) % 1440)}${category ? ` · ${category}` : ""}`,
          href: `/kalendarz?widok=dzien&data=${today}`,
        };
      });
    if (blocks.length > 0) groups.push({ scope: "cal", title: "Kalendarz", items: blocks });

    const clock = { today, nowMin: minutesNow(profile.timezone) };
    const sport = calendar.sport
      .filter((s) => s.date === today && sportStatus(s, clock) !== "missed")
      .map((s) => ({
        title: s.title,
        meta: `dziś ${formatTime(s.startMin)} · ${KIND_LABELS[s.kind]}`,
        href: !s.sessionId
          ? `/sport/szablony/${s.templateId}`
          : s.kind === "run"
            ? `/sport?miesiac=${today.slice(0, 7)}&bieg=${s.sessionId}`
            : s.kind === "other"
              ? `/sport?miesiac=${today.slice(0, 7)}&wybrany=s:${s.sessionId}`
              : `/sport/trening/${s.sessionId}`,
      }));
    for (const t of templatesRes.data ?? []) {
      const count = t.workout_template_items?.[0]?.count ?? 0;
      const form = rowsForm(count);
      sport.push({
        title: `Szablon ${t.name}`,
        meta: `siłownia · ${count} ${form === "one" ? "ćwiczenie" : form === "few" ? "ćwiczenia" : "ćwiczeń"}`,
        href: `/sport/szablony/${t.id}`,
      });
    }
    if (sport.length > 0) groups.push({ scope: "sport", title: "Sport", items: sport.slice(0, SPORT_LIMIT) });

    const activeHabits = mapHabits(habitsRes.data ?? [], schedulesRes.data ?? []).filter((h) => archivedSince(h, today) === null);
    if (activeHabits.length > 0) {
      // PostgREST cuts a response to 1000 rows, so read page by page
      const history: { habit_id: string; date: IsoDate }[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await supabase
          .from("habit_checks")
          .select("habit_id, date")
          .eq("user_id", user.id)
          .in("habit_id", activeHabits.map((h) => h.id))
          .gte("date", addDays(today, -CHECK_DAYS))
          .lte("date", today)
          .order("date", { ascending: true })
          .order("habit_id", { ascending: true })
          .range(offset, offset + 999);
        if (error) return { ok: false, message: "Nie udało się wczytać kontekstu." };
        history.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }
      const checks: Checks = new Map();
      for (const c of history) {
        const dates = checks.get(c.habit_id) ?? new Set<IsoDate>();
        dates.add(c.date);
        checks.set(c.habit_id, dates);
      }
      const habits = activeHabits
        .map((h) => ({ h, streak: currentStreak(h, checks, today, profile.weekStart) }))
        // A week counts as 7 days, to compare streaks of both kinds
        .sort((a, b) => b.streak.value * (b.streak.unit === "weeks" ? 7 : 1) - a.streak.value * (a.streak.unit === "weeks" ? 7 : 1))
        .slice(0, HABIT_LIMIT)
        .map(({ h, streak }) => {
          const schedule = scheduleOn(h, today);
          return {
            title: h.name,
            meta: `${schedule ? `${describeSchedule(schedule)} · ` : ""}seria ${streakLabel(streak)}`,
            href: `/nawyki/${h.id}`,
          };
        });
      groups.push({ scope: "hab", title: "Nawyki", items: habits });
    }

    const learn = [
      ...(booksRes.data ?? []).map((b) => ({
        title: b.title,
        meta: [b.author, BOOK_STATUS.now.label].filter(Boolean).join(" · "),
        href: "/nauka",
      })),
      ...(coursesRes.data ?? []).map((c) => ({
        title: c.title,
        meta: `${c.platform} · ${COURSE_STATUS.active}`,
        href: `/nauka/kursy?kurs=${c.id}`,
      })),
    ];
    if (learn.length > 0) groups.push({ scope: "learn", title: "Nauka", items: learn });

    const projects = [
      ...(projectsRes.data ?? []).map((p) => ({
        title: p.title,
        meta: `${p.project_areas.name} · ${PROJECT_STATUS.wip}`,
        href: `/projekty/${p.id}`,
      })),
      ...(tasksRes.data ?? []).map((t) => ({
        title: t.title,
        meta: `zadanie · ${t.projects.title}`,
        href: `/projekty/${t.projects.id}?zadanie=${t.id}`,
      })),
    ];
    if (projects.length > 0) groups.push({ scope: "proj", title: "Projekty", items: projects });

    const trips = (tripsRes.data ?? []).map((t) => ({
      title: t.title,
      meta: `${rangeText(t.start_date, t.end_date, true)} · ${whenText({ start: t.start_date, end: t.end_date }, today)}`,
      href: `/podroze/${t.id}`,
    }));
    if (trips.length > 0) groups.push({ scope: "travel", title: "Podróże", items: trips });

    const recipes = (recipesRes.data ?? []).map((r) => ({
      title: r.name,
      meta: `${mealOf(r.meal as Meal).label} · ${r.time_min} min`,
      href: `/odzywianie/przepisy?przepis=${r.id}`,
    }));
    if (recipes.length > 0) groups.push({ scope: "food", title: "Odżywianie", items: recipes });

    const modules: ContextGroup["items"] = [];
    if (subscriptions !== undefined && !subscriptions?.hidden) {
      const totals = subsTotals(subscriptions?.subs ?? []);
      const n = totals.active;
      const form = rowsForm(n);
      modules.push({
        title: "Pieniądze",
        meta:
          n === 0
            ? "moduł"
            : `${n} ${form === "one" ? "aktywna subskrypcja" : form === "few" ? "aktywne subskrypcje" : "aktywnych subskrypcji"} · ${formatMoney(totals.monthly / 100)} ${profile.currency} / mies.`,
        href: "/pieniadze",
      });
      const next = totals.next;
      if (next && next.days !== null && next.days <= RENEWAL_DAYS) {
        modules.push({
          title: next.name,
          meta: `Subskrypcje · ${formatMoney((next.price ?? 0) / 100)} ${profile.currency} · odnowienie ${next.days === 0 ? "dziś" : next.days === 1 ? "jutro" : `za ${next.days} dni`}`,
          href: "/pieniadze/subskrypcje",
        });
      }
    }
    modules.push({ title: "Nauka", meta: learnCount > 0 ? `${learnCount} w toku` : "moduł", href: "/nauka" });
    modules.push({
      title: "Projekty",
      meta: projectCount > 0 ? plPlural(projectCount, "projekt", "projekty", "projektów") : "moduł",
      href: "/projekty",
    });
    modules.push({
      title: "Podróże",
      meta: tripCount > 0 ? plPlural(tripCount, "nadchodzący", "nadchodzące", "nadchodzących") : "moduł",
      href: "/podroze",
    });
    modules.push({
      title: "Odżywianie",
      meta: recipeCount > 0 ? plPlural(recipeCount, "przepis", "przepisy", "przepisów") : "moduł",
      href: "/odzywianie",
    });
    const pages: ContextGroup["items"] = [];
    // The application server rejects system pages once more (defense in depth); the former books and projects pages
    // have their own modules
    for (const p of (pagesRes.data ?? []).filter((p) => !p.is_system && p.template_key !== "passwords" && !MOVED_PAGES[p.template_key ?? ""])) {
      const n = (p.page_blocks ?? []).reduce((sum, b) => sum + (b.page_rows ?? []).reduce((m, r) => m + (r.count ?? 0), 0), 0);
      const form = rowsForm(n);
      pages.push({
        title: p.title.trim() === "" ? "Nowa strona" : p.title,
        meta: `${n} ${form === "one" ? "pozycja" : form === "few" ? "pozycje" : "pozycji"}`,
        href: `/strony/${p.id}`,
      });
    }
    if (modules.length > 0) groups.push({ scope: "mod", title: "Moduły", items: modules });
    if (pages.length > 0) groups.push({ scope: "page", title: "Strony", items: pages });

    return { ok: true, groups: withoutRemovedModules(groups, await loadModules(supabase, user.id)) };
  } catch {
    return { ok: false, message: "Nie udało się wczytać kontekstu." };
  }
}
