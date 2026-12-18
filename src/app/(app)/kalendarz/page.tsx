import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { todayIso } from "@/components/controls/calendar-math";
import { ModuleHeader } from "@/components/shell/module-header";
import { CalendarView } from "@/features/calendar/calendar-view";
import {
  loadCalendar,
  loadCalendarProfile,
  loadPageDates,
  loadRenewals,
  loadTerms,
  minutesNow,
} from "@/features/calendar/load-calendar";
import { loadCalendarSettings } from "@/features/calendar/settings";
import { loadModules } from "@/features/modules/load-modules";
import { loadCalendarProjects } from "@/features/projects/load-calendar-projects";
import { loadBlockHabits } from "@/features/habits/load-habits";
import { addDays, parseCalendarParams, viewRange } from "@/features/calendar/view-range";
import { loadTripEvents } from "@/features/travel/load-travel";
import { createClient } from "@/lib/supabase/server";

type Query = Promise<{
  widok?: string;
  data?: string;
  nowy?: string;
  godzina?: string;
  tytul?: string;
  projekt?: string | string[];
}>;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

async function Calendar({ searchParams }: { searchParams: Query }) {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/logowanie");

  // Profile first: today's date and the week start set the query range
  const [profile, settings] = await Promise.all([
    loadCalendarProfile(supabase, user.id),
    loadCalendarSettings(supabase, user.id),
  ]);
  const today = todayIso(profile.timezone);
  const query = await searchParams;
  const { view: viewFromUrl, date } = parseCalendarParams(query, today);
  const explicitView =
    query.widok === "dzien" ||
    query.widok === "tydzien" ||
    query.widok === "miesiac";
  // `?widok=agenda` is a tab over the week of `data`
  const agenda = query.widok === "agenda";
  const view = agenda ? "tydzien" : explicitView ? viewFromUrl : settings.view;
  // The day view shows a week strip with dots, so the data covers the whole week
  const weekOrView = viewRange(
    view === "dzien" ? "tydzien" : view,
    date,
    profile.weekStart,
  );
  const range = weekOrView;
  const modules = await loadModules(supabase, user.id);
  const projectsPromise = loadCalendarProjects(supabase, user.id, range.from);
  // `?projekt=<id>` ("Zaplanuj blok" in a project). The database creates or finds the category before loadCalendar
  // reads the list: Next remembers reads within one render. Repeating it on refresh changes nothing.
  const project = query.projekt ? (await projectsPromise).projects.find((p) => p.id === query.projekt) : undefined;
  const category = project ? await supabase.rpc("project_category") : null;
  if (category?.error) console.error("Kalendarz: kategoria projektów", category.error);
  const [data, renewals, terms, pageDates, habits, projects, trips, savedCategory] = await Promise.all([
    loadCalendar(supabase, user.id, range, profile, undefined, { withStatuses: true }),
    // A module removed from the account has no entries in the calendar
    modules.includes("pieniadze") ? loadRenewals(supabase, user.id, range) : { items: [], sources: [] },
    modules.includes("nauka") ? loadTerms(supabase, user.id, range) : [],
    loadPageDates(supabase, user.id, range),
    loadBlockHabits(supabase, user.id, range),
    projectsPromise,
    // A trip read error does not break the calendar: no entries and a log
    modules.includes("podroze")
      ? loadTripEvents(supabase, user.id, range, profile).catch((e: unknown) => {
          console.error("Kalendarz: wyjazdy", e);
          return undefined;
        })
      : undefined,
    category?.error
      ? supabase.from("project_settings").select("category_id").eq("user_id", user.id).maybeSingle()
      : null,
  ]);

  // `?nowy=blok&data&godzina&tytul` (for example from quick add on Today) opens the new block dialog. An invalid or
  // missing `data` means today; an invalid or missing `godzina` means the next full hour (23:00 at the latest).
  const now = minutesNow(profile.timezone);
  // `?projekt=<id>` opens the same dialog with the project, tomorrow at that hour. An unknown or unavailable project
  // shows the plain calendar. When the database gave no category: the saved one, or by name.
  const nextHour = Math.min((Math.floor(now / 60) + 1) * 60, 23 * 60);
  const newBlock = project
    ? {
        date: addDays(today, 1),
        startMin: nextHour,
        title: project.title.slice(0, 120),
        categoryId:
          category?.data ??
          savedCategory?.data?.category_id ??
          data.categories
            .filter((c) => c.name.trim().toLowerCase() === "projekty")
            .sort((a, b) => Number(a.hidden) - Number(b.hidden) || a.position - b.position)
            .at(0)?.id ??
          null,
        project: { ...project, origin: "project" as const },
      }
    : query.nowy === "blok"
      ? {
          date,
          startMin:
            query.godzina && TIME.test(query.godzina)
              ? Number(query.godzina.slice(0, 2)) * 60 +
                Number(query.godzina.slice(3, 5))
              : nextHour,
          title: (query.tytul ?? "").slice(0, 120),
        }
      : null;

  return (
    <CalendarView
      view={view}
      date={date}
      today={today}
      nowMinutes={now}
      data={{ ...data, ...projects, habits, trips }}
      renewals={renewals}
      terms={terms}
      pageDates={pageDates}
      newBlock={newBlock}
      settings={settings}
      agenda={agenda}
    />
  );
}

export default function CalendarPage({
  searchParams,
}: {
  searchParams: Query;
}) {
  return (
    <Suspense fallback={<ModuleHeader title="Kalendarz" />}>
      <Calendar searchParams={searchParams} />
    </Suspense>
  );
}
