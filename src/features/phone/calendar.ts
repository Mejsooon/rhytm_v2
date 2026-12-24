import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { todayIso, type IsoDate } from "@/components/controls/calendar-math";
import { loadCalendar, loadCalendarProfile, loadPageDates, loadRenewals, loadTerms, minutesNow } from "@/features/calendar/load-calendar";
import { expandOccurrences } from "@/features/calendar/occurrences";
import { loadCalendarSettings } from "@/features/calendar/settings";
import { addDays } from "@/features/calendar/view-range";
import { loadBlockHabits } from "@/features/habits/load-habits";
import { loadModules } from "@/features/modules/load-modules";
import { loadCalendarProjects } from "@/features/projects/load-calendar-projects";
import { sportStatus } from "@/features/sport/model";
import { loadTripEvents, type TripCalendar } from "@/features/travel/load-travel";
import type { Database } from "@/types/database";
import type { PhoneCalendar } from "./contract";

// How far ahead a new slot for a moved block is looked for
const NEAR_DAYS = 8;

type Range = { from: IsoDate; to: IsoDate };

export async function loadPhoneCalendar(supabase: SupabaseClient<Database>, userId: string, range: Range, now = new Date()): Promise<PhoneCalendar> {
  const [profile, settings, modules, consent] = await Promise.all([
    loadCalendarProfile(supabase, userId),
    loadCalendarSettings(supabase, userId),
    loadModules(supabase, userId),
    supabase.from("profiles").select("health_consent").eq("user_id", userId).maybeSingle(),
  ]);
  if (consent.error) throw new Error(consent.error.message);
  const hasHealth = consent.data?.health_consent !== false;
  const today = todayIso(profile.timezone, now);
  const nowMin = minutesNow(profile.timezone, now);

  const loadBlocks = ({ from, to }: Range) => loadCalendar(supabase, userId, { from, to }, profile, today, { withStatuses: true });
  const loadTrips = (days: Range): Promise<TripCalendar | null> =>
    modules.includes("podroze")
      ? loadTripEvents(supabase, userId, days, profile).catch((e: unknown) => {
          console.error("Kalendarz w telefonie: wyjazdy", e);
          return null;
        })
      : Promise.resolve(null);
  const near = { from: today, to: addDays(today, NEAR_DAYS) };
  const isNearIn = range.from <= near.from && near.to <= range.to;

  const [data, renewals, terms, pageDates, habits, projects, trips, nearData, nearTrips, anyBlock] = await Promise.all([
    loadBlocks(range),
    modules.includes("pieniadze") ? loadRenewals(supabase, userId, range) : { items: [], sources: [] },
    modules.includes("nauka") ? loadTerms(supabase, userId, range) : [],
    loadPageDates(supabase, userId, range),
    loadBlockHabits(supabase, userId, range),
    loadCalendarProjects(supabase, userId, range.from),
    loadTrips(range),
    // A month far from today does not know what is taken this week
    isNearIn ? null : loadBlocks(near),
    isNearIn ? null : loadTrips(near),
    supabase.from("blocks").select("id").eq("user_id", userId).limit(1),
  ]);

  const { blocks, exceptions, sport } = nearData ?? data;
  const isNear = (day: IsoDate) => day >= near.from && day <= near.to;
  const busy = [
    ...expandOccurrences(blocks, exceptions, near.from, near.to).map((o) => ({ day: o.date, startMin: o.startMin, endMin: o.startMin + o.durationMin })),
    ...sport.filter((item) => isNear(item.date) && sportStatus(item, { today, nowMin }) !== "missed").map((item) => ({ day: item.date, startMin: item.startMin, endMin: item.startMin + item.durationMin })),
    ...((nearData ? nearTrips : trips)?.events ?? []).flatMap((e) => (e.startMin === null || e.endMin === null || !isNear(e.date) ? [] : { day: e.date, startMin: e.startMin, endMin: e.endMin })),
  ];

  const shownSources = new Set(renewals.sources.filter((source) => source.shown).map((source) => source.fieldId));
  const categoryOf = new Map(data.blocks.map((block) => [block.id, block.category_id]));
  return {
    profile: { ...profile, autoRoutines: settings.autoRoutines },
    layers: { showSport: settings.showSport, showRenewals: settings.showRenewals, showPages: settings.showPages },
    blockMin: settings.blockMin,
    weekNumbers: settings.weekNumbers,
    hasHealth,
    // An error here must not show the first steps to someone who has blocks
    hasBlocks: anyBlock.error !== null || anyBlock.data.length > 0,
    range,
    today,
    categories: data.categories,
    occurrences: expandOccurrences(data.blocks, data.exceptions, range.from, range.to),
    statuses: data.statuses,
    statusSince: data.statusSince,
    tasks: data.tasks,
    taskProjects: Object.fromEntries([...(projects.projectTasks ?? [])].map(([id, { project }]) => [id, project.title])),
    blockProjects: Object.fromEntries(projects.blockProjects),
    projects: projects.projects,
    projectCategoryId: projects.projectCategoryId,
    seriesStarts: Object.fromEntries(data.blocks.filter((block) => block.recurrence !== null).map((block) => [block.id, block.start_local.slice(0, 10)])),
    habits: habits.habits,
    checks: [...habits.checks].map(([habitId, dates]) => [habitId, [...dates]]),
    progress: habits.progress,
    sport: hasHealth ? data.sport : [],
    renewals: renewals.items.filter((item) => shownSources.has(item.fieldId)),
    terms,
    pageDates,
    trips: trips && {
      context: trips.context,
      trips: trips.trips,
      skips: Object.entries(trips.skips).flatMap(([tripId, items]) => items.filter((item) => hasHealth || !item.key.startsWith("t:")).map((item) => ({ ...item, tripId, categoryId: categoryOf.get(item.key.split(":")[1]) ?? null }))),
    },
    busy,
  };
}
