import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { loadCalendar, loadCalendarProjects, rpc, projectSettings } = vi.hoisted(() => ({ loadCalendar: vi.fn(), loadCalendarProjects: vi.fn(), rpc: vi.fn(), projectSettings: { current: null as unknown } }));
vi.mock("@/features/modules/load-modules", () => ({ loadModules: async () => ["pieniadze", "nauka", "projekty", "podroze", "odzywianie"] }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
    from: () => projectSettings.current,
    rpc,
  }),
}));
vi.mock("@/components/controls/calendar-math", async (original) => ({ ...(await original<object>()), todayIso: () => "2026-11-17" }));
vi.mock("@/features/calendar/load-calendar", () => ({
  loadCalendar,
  loadCalendarProfile: async () => ({ timezone: "Europe/Warsaw", weekStart: "mon", clock: "24", currency: "zł" }),
  loadRenewals: async () => ({ items: [], sources: [] }),
  loadTerms: async () => [],
  loadPageDates: async () => [],
  minutesNow: () => 16 * 60 + 20,
}));
vi.mock("@/features/calendar/settings", () => ({ loadCalendarSettings: async () => ({ view: "tydzien" }) }));
vi.mock("@/features/habits/load-habits", () => ({ loadBlockHabits: async () => ({}) }));
vi.mock("@/features/projects/load-calendar-projects", () => ({ loadCalendarProjects }));
vi.mock("@/features/travel/load-travel", () => ({ loadTripEvents: async () => ({ context: {}, trips: [], events: [], skips: {} }) }));
vi.mock("@/features/calendar/calendar-view", () => ({ CalendarView: () => null }));

import CalendarPage from "./page";

// The page wraps its data in Suspense; call the inner server component directly
async function newBlock(query: Record<string, string>) {
  const suspense = CalendarPage({ searchParams: Promise.resolve(query) }) as ReactElement<{ children: ReactElement }>;
  const inner = suspense.props.children as ReactElement<Record<string, unknown>> & {
    type: (p: Record<string, unknown>) => Promise<ReactElement<Record<string, unknown>>>;
  };
  return (await inner.type(inner.props)).props.newBlock;
}

beforeEach(() => {
  vi.clearAllMocks();
  rpc.mockResolvedValue({ data: "c7", error: null });
  projectSettings.current = fakeTable({ data: { category_id: "c7" } });
  loadCalendarProjects.mockResolvedValue({
    projects: [{ id: "p1", title: "rhytm v3", status: "wip", color: 3 }],
    blockProjects: new Map(),
  });
  loadCalendar.mockResolvedValue({
    categories: [
      { id: "c1", name: "Studia", hidden: false, position: 0 },
      { id: "c2", name: "Projekty", hidden: false, position: 1 },
      { id: "c7", name: "Zmieniona nazwa", hidden: false, position: 2 },
    ],
  });
});

describe("`/kalendarz?projekt=`", () => {
  it("new block tomorrow at the next full hour, with the project's name, the projects category and the origin \"project\"", async () => {
    expect(await newBlock({ projekt: "p1" })).toEqual({
      date: "2026-11-18",
      startMin: 17 * 60,
      title: "rhytm v3",
      categoryId: "c7",
      project: { id: "p1", title: "rhytm v3", status: "wip", color: 3, origin: "project" },
    });
  });

  it("the database creates or finds the category before the calendar loads it", async () => {
    const categories: object[] = [];
    rpc.mockImplementation(async () => {
      categories.push({ id: "nowa", name: "Projekty", hidden: false, position: 0 });
      return { data: "nowa", error: null };
    });
    let loaded: object[] = [];
    loadCalendar.mockImplementation(async () => ({ categories: (loaded = [...categories]) }));
    expect(await newBlock({ projekt: "p1" })).toMatchObject({ categoryId: "nowa" });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("project_category");
    expect(loaded).toEqual([expect.objectContaining({ id: "nowa" })]);
  });

  it("a category error does not stop the page: the saved one, and without it the one named \"Projekty\"", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { message: "x" } });
    expect(await newBlock({ projekt: "p1" })).toMatchObject({ categoryId: "c7" });
    projectSettings.current = fakeTable({ data: { category_id: null } });
    expect(await newBlock({ projekt: "p1" })).toMatchObject({ categoryId: "c2" });
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });

  it("saves nothing without a project from the list", async () => {
    await newBlock({});
    await newBlock({ nowy: "blok" });
    await newBlock({ projekt: "nie-ma" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("block projects start on the same day as blocks: the day view reads the whole week", async () => {
    await newBlock({ widok: "dzien", data: "2026-11-19" });
    expect(loadCalendar.mock.lastCall?.[2].from).toBe("2026-11-16");
    expect(loadCalendarProjects.mock.lastCall?.[2]).toBe("2026-11-16");
  });

  it("an unknown project opens the plain calendar", async () => {
    expect(await newBlock({ projekt: "nie-ma" })).toBeNull();
  });
});
