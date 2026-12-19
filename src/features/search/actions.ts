"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { todayIso } from "@/components/controls/calendar-math";
import { hasAssistant } from "@/features/assistant/load-chat";
import { expandOccurrences } from "@/features/calendar/occurrences";
import type { BlockRow, ExceptionRow } from "@/features/calendar/occurrences";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { loadRecipeCount } from "@/features/food/load-food";
import { mealOf, type Meal } from "@/features/food/model";
import { currentStreak } from "@/features/habits/model";
import type { Checks } from "@/features/habits/model";
import { mapHabits } from "@/features/habits/load-habits";
import { loadLearnCount } from "@/features/learn/load-learn";
import { BOOK_STATUS, COURSE_STATUS, type BookStatus, type Course } from "@/features/learn/model";
import { loadModules } from "@/features/modules/load-modules";
import { withoutRemovedModules } from "@/features/modules/model";
import { MOVED_PAGES, NOT_MOVED } from "@/features/pages/catalog";
import { foldText } from "@/features/pages/table-model";
import { rowsLabel } from "@/features/pages/rows-label";
import { loadProjectCount } from "@/features/projects/load-projects";
import { PROJECT_STATUS, type ProjectStatus } from "@/features/projects/model";
import { formatKm, plPlural } from "@/features/sport/model";
import { loadTripCount } from "@/features/travel/load-travel";
import { rangeText, whenText } from "@/features/travel/model";
import { createClient } from "@/lib/supabase/server";
import { formatClockTime, safeTimezone } from "@/lib/time/timezones";

// Only data of the signed-in user (RLS plus an explicit user_id filter). The vault: never secret fields or rows of the
// passwords module; those rows are not even fetched.

export type SearchItem = { title: string; meta: string; href: string };
export type SearchGroup = {
  title: "Moduły" | "Strony" | "Wiersze stron" | "Kalendarz" | "Sport" | "Nawyki i sen" | "Nauka" | "Projekty" | "Podróże" | "Odżywianie";
  items: SearchItem[];
};
export type SearchResult =
  | { ok: true; groups: SearchGroup[] }
  | { ok: false; message: string };

const LIMIT = 5;
const MIN_CHARS = 2;
const MAX_CHARS = 80;
// How far ahead to look for the next occurrence of a block, and how many days of checks count towards a streak
const DAYS_AHEAD = 60;
const CHECK_DAYS = 366;
const WEEKDAYS = ["", "pn", "wt", "śr", "czw", "pt", "sob", "nd"];

const querySchema = z.string().trim().max(MAX_CHARS, "Fraza jest za długa.");

export async function searchAll(q: string): Promise<SearchResult> {
  const parsed = querySchema.safeParse(q);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Nieprawidłowa fraza." };
  }
  // PostgREST turns `*` in ilike into `%` and it cannot be escaped, so asterisks are removed from the query
  const query = parsed.data.replace(/\*/g, "").trim();
  if (query.length < MIN_CHARS) return { ok: true, groups: [] };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  // In ilike \ % _ are ordinary characters of the query, not wildcards
  const pattern = `%${query.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

  // Quoted value for .or(), so commas and brackets in the query do not break the filter: \ goes before \ and "
  const quotedPattern = `"${pattern.replace(/[\\"]/g, (char) => `\\${char}`)}"`;
  const matchesLearn = ["nauka", "ksiazki", "kursy"].some((name) => name.includes(foldText(query)));
  const matchesProjects = "projekty".includes(foldText(query));
  const matchesTravel = ["podroze", "wyjazdy"].some((name) => name.includes(foldText(query)));
  const matchesFood = ["odzywianie", "przepisy"].some((name) => name.includes(foldText(query)));

  const matchesChat = "rozmowy".includes(foldText(query));

  const [
    profileResult, pagesResult, fieldsResult, blocksResult, habitsResult, sportResult, templatesResult, exercisesResult, booksResult, coursesResult, learnCount,
    projectsResult, tasksResult, projectCount, recipesResult, recipeCount, tripsResult, pointsResult, bookingsResult, showsChat,
  ] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("timezone, week_start, clock")
        .eq("user_id", user.id)
        .maybeSingle(),
      // The user's pages with the number of top-level rows, and system pages (passwords only by title, without a row
      // count); without the former books and projects pages
      supabase
        .from("pages")
        .select("id, title, is_system, hidden, template_key, page_blocks(page_rows(count))")
        .eq("user_id", user.id)
        // Only former modules could be hidden; the user's pages always count
        .or("hidden.eq.false,is_system.eq.false")
        .or(NOT_MOVED)
        .is("deleted_at", null)
        .is("page_blocks.deleted_at", null)
        .is("page_blocks.page_rows.deleted_at", null)
        .is("page_blocks.page_rows.parent_id", null)
        .ilike("title", pattern)
        .order("position", { ascending: true })
        .limit(LIMIT),
      // Title fields only; never secret ones
      supabase
        .from("page_fields")
        .select(
          "id, block_id, page_blocks!inner(id, page_id, deleted_at, pages!inner(id, title, is_system, hidden, template_key, deleted_at))",
        )
        .eq("user_id", user.id)
        .eq("is_title", true)
        .neq("type", "secret")
        .is("page_blocks.deleted_at", null)
        .is("page_blocks.pages.deleted_at", null),
      supabase
        .from("blocks")
        .select("*, block_exceptions(*)")
        .eq("user_id", user.id)
        .ilike("title", pattern)
        .order("start_local", { ascending: false })
        .limit(LIMIT),
      supabase
        .from("habits")
        .select("*, habit_schedules(*)")
        .eq("user_id", user.id)
        .ilike("name", pattern)
        .order("name", { ascending: true })
        .limit(LIMIT),
      supabase
        .from("sport_sessions")
        .select("id, title, type, start_local, runs(distance_km)")
        .eq("user_id", user.id)
        .eq("draft", false)
        .ilike("title", pattern)
        .order("start_local", { ascending: false })
        .limit(LIMIT),
      supabase
        .from("workout_templates")
        .select("id, name, workout_template_items(count)")
        .eq("user_id", user.id)
        .ilike("name", pattern)
        .order("name", { ascending: true })
        .limit(LIMIT),
      supabase
        .from("exercises")
        .select("id, name")
        .eq("user_id", user.id)
        .ilike("name", pattern)
        .order("name", { ascending: true })
        .limit(LIMIT),
      supabase
        .from("learn_books")
        .select("title, author, status")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .or(`title.ilike.${quotedPattern},author.ilike.${quotedPattern}`)
        .order("title", { ascending: true })
        .limit(LIMIT),
      supabase
        .from("learn_courses")
        .select("id, title, platform, status")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .ilike("title", pattern)
        .order("title", { ascending: true })
        .limit(LIMIT),
      // A counter error hides only the number next to the module
      matchesLearn ? loadLearnCount(supabase, user.id).catch(() => 0) : 0,
      supabase
        .from("projects")
        .select("id, title, status, project_areas(name)")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .ilike("title", pattern)
        .order("title", { ascending: true })
        .limit(LIMIT),
      // Open tasks of live, unfinished projects
      supabase
        .from("project_tasks")
        .select("id, title, projects!inner(id, title)")
        .eq("user_id", user.id)
        .neq("status", "done")
        .is("deleted_at", null)
        .is("projects.deleted_at", null)
        .neq("projects.status", "done")
        .ilike("title", pattern)
        .order("title", { ascending: true })
        .limit(LIMIT),
      matchesProjects
        ? loadProjectCount(supabase, user.id).catch((e) => {
            console.error("Szukaj: nie udało się policzyć projektów", e);
            return 0;
          })
        : 0,
      supabase
        .from("food_recipes")
        .select("id, name, meal, time_min")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .ilike("name", pattern)
        .order("name", { ascending: true })
        .limit(LIMIT),
      matchesFood
        ? loadRecipeCount(supabase, user.id).catch((e) => {
            console.error("Szukaj: nie udało się policzyć przepisów", e);
            return 0;
          })
        : 0,
      // Past trips too, newest first
      supabase
        .from("trips")
        .select("id, title, start_date, end_date")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .or(`title.ilike.${quotedPattern},country.ilike.${quotedPattern}`)
        .order("start_date", { ascending: false })
        .limit(LIMIT),
      supabase
        .from("trip_points")
        .select("id, title, day, trips!inner(id, title)")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .is("trips.deleted_at", null)
        .or(`title.ilike.${quotedPattern},place.ilike.${quotedPattern}`)
        .order("created_at", { ascending: false })
        .limit(LIMIT),
      supabase
        .from("trip_bookings")
        .select("id, title, code, trips!inner(id, title)")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .is("trips.deleted_at", null)
        .or(`title.ilike.${quotedPattern},code.ilike.${quotedPattern}`)
        .order("created_at", { ascending: false })
        .limit(LIMIT),
      matchesChat && hasAssistant(supabase, user.id).catch(() => false),
    ]);

  if (
    [pagesResult, fieldsResult, blocksResult, habitsResult, sportResult, templatesResult, exercisesResult, booksResult, coursesResult].some((r) => r.error)
  ) {
    return { ok: false, message: "Nie udało się wyszukać." };
  }
  // Errors of projects, food and travel hide only their own results
  for (const r of [projectsResult, tasksResult]) if (r.error) console.error("Szukaj: nie udało się przeszukać Projektów", r.error);
  if (recipesResult.error) console.error("Szukaj: nie udało się przeszukać przepisów", recipesResult.error);
  for (const r of [tripsResult, pointsResult, bookingsResult]) if (r.error) console.error("Szukaj: nie udało się przeszukać Podróży", r.error);

  const timezone = safeTimezone(profileResult.data?.timezone);
  const weekStart = profileResult.data?.week_start === "sun" ? "sun" : "mon";
  const clock = profileResult.data?.clock === "12" ? "12" : "24";
  const today = todayIso(timezone);

  // The application server rejects the passwords page once more (defense in depth); rows of the former books and
  // projects pages live in their modules
  const fields = (fieldsResult.data ?? []).filter(
    (f) =>
      f.page_blocks &&
      f.page_blocks.pages &&
      f.page_blocks.pages.template_key !== "passwords" &&
      !MOVED_PAGES[f.page_blocks.pages.template_key ?? ""],
  );
  const titleFieldIds = fields.map((f) => f.id);
  const blockIds = [...new Set(fields.map((f) => f.block_id))];
  const habitRows = habitsResult.data ?? [];
  const habitIds = habitRows.map((h) => h.id);

  const [rowsResult, checksResult, tripCount] = await Promise.all([
    titleFieldIds.length === 0
      ? Promise.resolve({ data: [], error: null })
      : supabase
          .from("page_rows")
          // Only values of title fields (aliases t0, t1…), never the whole `values` of a row
          .select(["id", "block_id", ...titleFieldIds.map((id, i) => `t${i}:values->>${id}`)].join(","))
          .eq("user_id", user.id)
          .is("deleted_at", null)
          .in("block_id", blockIds)
          .or(titleFieldIds.map((id) => `values->>${id}.ilike.${quotedPattern}`).join(","))
          .order("updated_at", { ascending: false })
          .limit(LIMIT),
    habitIds.length === 0
      ? Promise.resolve({ data: [], error: null })
      : supabase
          .from("habit_checks")
          .select("habit_id, date")
          .eq("user_id", user.id)
          .in("habit_id", habitIds)
          .gte("date", addDays(today, -CHECK_DAYS))
          .order("date", { ascending: false })
          .limit(1000),
    matchesTravel
      ? loadTripCount(supabase, user.id, today).catch((e) => {
          console.error("Szukaj: nie udało się policzyć wyjazdów", e);
          return 0;
        })
      : 0,
  ]);
  if (rowsResult.error || checksResult.error) {
    return { ok: false, message: "Nie udało się wyszukać." };
  }

  const groups: SearchGroup[] = [];

  const rowItems: SearchItem[] = [];
  const moduleItems: SearchItem[] = [];
  const pageItems: SearchItem[] = [];
  // The system page is called "Subskrypcje" and the module "Pieniądze": both names find it
  const moneyHidden = fields.some(({ page_blocks: { pages: p } }) => p.is_system && p.template_key === "subscriptions" && p.hidden);
  if ((!moneyHidden && "pieniadze".includes(foldText(query))) || (pagesResult.data ?? []).some((p) => p.is_system && p.template_key === "subscriptions")) {
    moduleItems.push({ title: "Pieniądze", meta: "moduł", href: "/pieniadze" });
  }
  if (matchesLearn) moduleItems.push({ title: "Nauka", meta: learnCount > 0 ? `${learnCount} w toku` : "moduł", href: "/nauka" });
  if (matchesProjects)
    moduleItems.push({
      title: "Projekty",
      meta: projectCount > 0 ? plPlural(projectCount, "projekt", "projekty", "projektów") : "moduł",
      href: "/projekty",
    });
  if (matchesTravel)
    moduleItems.push({
      title: "Podróże",
      meta: tripCount > 0 ? plPlural(tripCount, "nadchodzący", "nadchodzące", "nadchodzących") : "moduł",
      href: "/podroze",
    });
  if (matchesFood)
    moduleItems.push({
      title: "Odżywianie",
      meta: recipeCount > 0 ? plPlural(recipeCount, "przepis", "przepisy", "przepisów") : "moduł",
      href: "/odzywianie",
    });
  if (showsChat) moduleItems.push({ title: "Rozmowy", meta: "asystent", href: "/rozmowy" });
  for (const p of pagesResult.data ?? []) {
    if (p.is_system) {
      if (p.template_key !== "subscriptions") moduleItems.push({ title: p.title, meta: "moduł", href: "/hasla" });
      continue;
    }
    const rows = (p.page_blocks ?? []).reduce(
      (sum, b) => sum + (b.page_rows ?? []).reduce((n, r) => n + (r.count ?? 0), 0),
      0,
    );
    pageItems.push({
      title: p.title.trim() === "" ? "Nowa strona" : p.title,
      meta: rowsLabel(rows),
      href: `/strony/${p.id}`,
    });
  }
  for (const row of (rowsResult.data ?? []) as unknown as Record<string, unknown>[]) {
    const blockFields = fields.filter((f) => f.block_id === row.block_id);
    // Row title = the first title field of the block with text (alias t<n> = the n-th title field)
    let title = "";
    for (const f of blockFields) {
      const v = row[`t${titleFieldIds.indexOf(f.id)}`];
      if (typeof v === "string" && v.trim() !== "") {
        title = v;
        break;
      }
    }
    const page = blockFields[0]?.page_blocks?.pages;
    if (title === "" || !page) continue;
    rowItems.push({
      title,
      meta: `w ${page.title.trim() === "" ? "Nowa strona" : page.title}`,
      href: page.template_key === "subscriptions" && page.is_system ? "/pieniadze/subskrypcje" : `/strony/${page.id}?wiersz=${row.id}`,
    });
  }
  if (moduleItems.length > 0) groups.push({ title: "Moduły", items: moduleItems.slice(0, LIMIT) });
  if (pageItems.length > 0) groups.push({ title: "Strony", items: pageItems });
  if (rowItems.length > 0) groups.push({ title: "Wiersze stron", items: rowItems });

  const calendarItems: SearchItem[] = [];
  for (const b of blocksResult.data ?? []) {
    const { block_exceptions: exceptions, ...block } = b;
    const blocks = [block as BlockRow];
    const blockExceptions = (exceptions ?? []) as ExceptionRow[];
    const startDate = block.start_local.slice(0, 10);
    let occurrence = expandOccurrences(blocks, blockExceptions, today, addDays(today, DAYS_AHEAD))[0];
    if (!occurrence) {
      // A finished series or a past block: the last occurrence before today
      const from = startDate > addDays(today, -400) ? startDate : addDays(today, -400);
      const past = expandOccurrences(blocks, blockExceptions, from, addDays(today, -1));
      occurrence = past[past.length - 1];
    }
    const date = occurrence?.date ?? startDate;
    const start = occurrence
      ? occurrence.startMin
      : Number(block.start_local.slice(11, 13)) * 60 + Number(block.start_local.slice(14, 16));
    const startTime = formatClockTime(Math.floor(start / 60), start % 60, clock);
    // Today shows the time range, other days only the start
    let time = startTime;
    if (date === today && occurrence) {
      const end = (start + occurrence.durationMin) % 1440;
      time = `${startTime}–${formatClockTime(Math.floor(end / 60), end % 60, clock)}`;
    }
    const day =
      date === today ? "dziś" : `${WEEKDAYS[weekdayOf(date)]} ${date.slice(8, 10)}.${date.slice(5, 7)}`;
    calendarItems.push({
      title: block.title,
      meta: `${day} ${time}`,
      href: `/kalendarz?widok=dzien&data=${date}`,
    });
  }
  if (calendarItems.length > 0) groups.push({ title: "Kalendarz", items: calendarItems });

  const sportItems: SearchItem[] = [];
  for (const s of sportResult.data ?? []) {
    const date = s.start_local.slice(0, 10);
    const day = `${WEEKDAYS[weekdayOf(date)]} ${date.slice(8, 10)}.${date.slice(5, 7)}`;
    const isRun = s.type === "run";
    const km = Array.isArray(s.runs) ? s.runs[0]?.distance_km : s.runs?.distance_km;
    sportItems.push({
      title: s.title,
      meta: isRun && typeof km === "number" ? `${day} · ${formatKm(km)} km` : day,
      href: isRun
        ? `/sport?miesiac=${date.slice(0, 7)}&bieg=${s.id}`
        : s.type === "other"
          ? `/sport?miesiac=${date.slice(0, 7)}&wybrany=s:${s.id}`
          : `/sport/trening/${s.id}`,
    });
  }
  for (const t of templatesResult.data ?? []) {
    const count = t.workout_template_items?.[0]?.count ?? 0;
    const noun = count === 1 ? "ćwiczenie" : count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14) ? "ćwiczenia" : "ćwiczeń";
    sportItems.push({
      title: `Szablon ${t.name}`,
      meta: `trening siłowy · ${count} ${noun}`,
      href: `/sport/szablony/${t.id}`,
    });
  }
  for (const c of exercisesResult.data ?? []) {
    sportItems.push({ title: c.name, meta: "ćwiczenie · historia i rekordy", href: `/sport/cwiczenia/${c.id}` });
  }
  if (sportItems.length > 0) groups.push({ title: "Sport", items: sportItems });

  if (habitRows.length > 0) {
    const schedules = habitRows.flatMap((h) => h.habit_schedules ?? []);
    const habits = mapHabits(habitRows, schedules);
    const checks: Checks = new Map();
    for (const c of checksResult.data ?? []) {
      const days = checks.get(c.habit_id) ?? new Set<string>();
      days.add(c.date);
      checks.set(c.habit_id, days);
    }
    groups.push({
      title: "Nawyki i sen",
      items: habits.map((h) => {
        const streak = currentStreak(h, checks, today, weekStart);
        const meta =
          streak.unit === "weeks"
            ? `seria ${streak.value} tyg.`
            : `seria ${streak.value} ${streak.value === 1 ? "dzień" : "dni"}`;
        return { title: h.name, meta, href: `/nawyki/${h.id}` };
      }),
    });
  }

  const learnItems: SearchItem[] = [
    ...(booksResult.data ?? []).map((b) => ({
      title: b.title,
      meta: [b.author, BOOK_STATUS[b.status as BookStatus].label].filter(Boolean).join(" · "),
      href: "/nauka",
    })),
    ...(coursesResult.data ?? []).map((c) => ({
      title: c.title,
      meta: `${c.platform} · ${COURSE_STATUS[c.status as Course["status"]]}`,
      href: `/nauka/kursy?kurs=${c.id}`,
    })),
  ];
  if (learnItems.length > 0) groups.push({ title: "Nauka", items: learnItems });

  const projectItems: SearchItem[] = [
    ...(projectsResult.data ?? []).map((p) => ({
      title: p.title,
      meta: `${p.project_areas.name} · ${PROJECT_STATUS[p.status as ProjectStatus]}`,
      href: `/projekty/${p.id}`,
    })),
    ...(tasksResult.data ?? []).map((t) => ({
      title: t.title,
      meta: `zadanie · ${t.projects.title}`,
      href: `/projekty/${t.projects.id}?zadanie=${t.id}`,
    })),
  ];
  if (projectItems.length > 0) groups.push({ title: "Projekty", items: projectItems });

  const travelItems: SearchItem[] = [
    ...(tripsResult.data ?? []).map((t) => ({
      title: t.title,
      meta: `${rangeText(t.start_date, t.end_date, true)} · ${whenText({ start: t.start_date, end: t.end_date }, today)}`,
      href: `/podroze/${t.id}`,
    })),
    ...(pointsResult.data ?? []).map((p) => ({
      title: p.title,
      meta: `punkt planu · ${p.trips.title}, dzień ${p.day}`,
      href: `/podroze/${p.trips.id}`,
    })),
    ...(bookingsResult.data ?? []).map((r) => ({
      title: r.title,
      meta: ["rezerwacja", r.trips.title, r.code].filter(Boolean).join(" · "),
      href: `/podroze/${r.trips.id}`,
    })),
  ];
  if (travelItems.length > 0) groups.push({ title: "Podróże", items: travelItems });

  const foodItems: SearchItem[] = (recipesResult.data ?? []).map((r) => ({
    title: r.name,
    meta: `${mealOf(r.meal as Meal).label} · ${r.time_min} min`,
    href: `/odzywianie/przepisy?przepis=${r.id}`,
  }));
  if (foodItems.length > 0) groups.push({ title: "Odżywianie", items: foodItems });

  // Results of a module removed from the account are dropped here; query limits stay, because this is rare
  return { ok: true, groups: withoutRemovedModules(groups, await loadModules(supabase, user.id)) };
}
