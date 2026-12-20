import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { loadCalendar } from "@/features/calendar/load-calendar";
import { loadHabitsPage } from "@/features/habits/load-habits";
import { entry, foodData } from "@/features/food/test-data";
import { loadEntries, loadFood } from "@/features/food/load-food";
import { addDays } from "@/features/calendar/view-range";
import { loadLearn } from "@/features/learn/load-learn";
import { learnData, makeBook } from "@/features/learn/test-data";
import { loadMoney } from "@/features/money/load-money";
import { moneyData } from "@/features/money/test-data";
import { loadProjects } from "@/features/projects/load-projects";
import { makeProject, makeTasks, projectsData } from "@/features/projects/test-data";
import { loadSport } from "@/features/sport/load-sport";
import { run, sportData } from "@/features/sport/sport-test-data";
import { loadTravel, loadTripProfile } from "@/features/travel/load-travel";
import { lisbon, travelData } from "@/features/travel/test-data";
import { fakeTable } from "@/test-utils/fake-supabase";
import type { Database } from "@/types/database";
import { SOURCES, type SourceKey } from "../sources";
import { loadContext, SourceError, startContext } from "./load-context";
import { calendarInput, habit, habitsData, night, texts, TODAY } from "./test-data";

const ALL = Object.keys(SOURCES) as SourceKey[];
const many = <T>(n: number, make: (i: number) => T) => Array.from({ length: n }, (_, i) => make(i));
const back = (i: number) => addDays(TODAY, -i);

vi.mock("@/features/calendar/load-calendar", async (original) => ({ ...(await original<object>()), loadCalendar: vi.fn() }));
vi.mock("@/features/habits/load-habits", () => ({ loadHabitsPage: vi.fn() }));
vi.mock("@/features/money/load-money", () => ({ loadMoney: vi.fn() }));
vi.mock("@/features/projects/load-projects", () => ({ loadProjects: vi.fn() }));
vi.mock("@/features/sport/load-sport", () => ({ loadSport: vi.fn() }));
vi.mock("@/features/food/load-food", () => ({ loadFood: vi.fn(), loadEntries: vi.fn() }));
vi.mock("@/features/learn/load-learn", async (original) => ({ readAllPages: (await original<typeof import("@/features/learn/load-learn")>()).readAllPages, loadLearn: vi.fn() }));
vi.mock("@/features/travel/load-travel", () => ({ loadTravel: vi.fn(), loadTripProfile: vi.fn() }));

const now = new Date("2026-11-17T15:05:00Z");
const table = fakeTable({ data: [] });
const from = vi.fn(() => table);
const supabase = { from } as unknown as SupabaseClient<Database>;
const load = (sources: Parameters<typeof loadContext>[2], deep = false) => loadContext(supabase, "u1", sources, { deep, now });

beforeEach(() => {
  vi.clearAllMocks();
  const profile = { timezone: "Europe/Warsaw", today: TODAY, nowMin: 965, weekStart: "mon" as const, clock: "24" as const, currency: "zł" };
  vi.mocked(loadTripProfile).mockResolvedValue(profile);
  vi.mocked(loadCalendar).mockResolvedValue({ ...calendarInput([["x", "2026-11-16T10:00", 90, "done"]]), statusSince: TODAY, profile });
  vi.mocked(loadHabitsPage).mockResolvedValue(habitsData({ sleepLogs: [night(TODAY, "23:00", "07:00")] }));
  vi.mocked(loadMoney).mockResolvedValue(moneyData());
  vi.mocked(loadProjects).mockResolvedValue(projectsData());
  vi.mocked(loadSport).mockResolvedValue(sportData());
});

describe("loadContext", () => {
  it("returns contexts in the given order and the time in the profile's zone", async () => {
    const { header, contexts, links } = await load(["sleep", "money", "habits", "sport"]);
    expect(header).toBe("Dziś jest wtorek, 17 listopada 2026, godzina 16:05.");
    expect(contexts.map((c) => c.source)).toEqual(["sleep", "money", "habits", "sport"]);
    expect(contexts[1].facts[0].id).toBe("M1");
    expect(links).toEqual([]);
  });

  it("runs only the needed loaders and the shared ones once", async () => {
    await load(["sleep", "habits"]);
    expect(loadHabitsPage).toHaveBeenCalledTimes(1);
    for (const other of [loadCalendar, loadMoney, loadProjects, loadSport]) expect(other).not.toHaveBeenCalled();

    await load(["calendar", "projects"], true);
    expect(loadCalendar).toHaveBeenCalledTimes(1);
    expect(vi.mocked(loadCalendar).mock.calls[0][2]).toEqual({ from: "2026-10-19", to: "2026-11-24" });
    expect(loadHabitsPage).toHaveBeenCalledTimes(1);
  });

  it("counts project hours from the user's own links", async () => {
    from.mockReturnValueOnce(fakeTable({ data: [{ block_id: "x", project_id: "v3" }] }));
    const { contexts } = await load(["projects"]);
    expect(texts(contexts[0])).toContain("Projekt „rhytm v3”: w ostatnich 14 dniach 1:30 h w zrobionych blokach (razem z częściowymi) z 16 h planu (8 h tygodniowo).");
  });

  it("what is read ahead is not read again, and a failure of what is not needed is dropped", async () => {
    vi.mocked(loadMoney).mockRejectedValueOnce(new Error("database"));
    const read = startContext(supabase, "u1", ["calendar", "money"], { deep: false, now });
    const { contexts } = await read(["calendar", "sleep"]);
    expect(contexts.map((c) => c.source)).toEqual(["calendar", "sleep"]);
    expect([loadCalendar, loadMoney, loadHabitsPage].map((x) => vi.mocked(x).mock.calls.length)).toEqual([1, 1, 1]);
    expect(loadProjects).not.toHaveBeenCalled();
    await expect(read(["money"])).rejects.toMatchObject({ source: "money" });
  });

  it("reads single entries of the days that were asked for, with the user's own id", async () => {
    const read = startContext(supabase, "u1", [], { deep: false, now });
    const { rows, contexts } = await read(["calendar"], { source: "calendar", from: "2026-11-16", to: "2026-11-16", showWorkouts: false });
    expect(vi.mocked(loadCalendar).mock.calls.map(([, user, range]) => [user, range])).toContainEqual(["u1", { from: "2026-11-16", to: "2026-11-16" }]);
    expect(rows).toEqual(["pon. 16.11 10:00–11:30 Blok x (bez kategorii): zrobione"]);
    expect(contexts).toHaveLength(1);
    // Meals older than the summary are read from the database
    vi.mocked(loadFood).mockResolvedValue(foodData());
    vi.mocked(loadEntries).mockResolvedValue([entry("2026-08-01", "br", "ow", 1, "eaten")]);
    expect((await read(["food"], { source: "food", from: "2026-08-01", to: "2026-08-02", showWorkouts: false })).rows).toHaveLength(1);
    expect(loadEntries).toHaveBeenCalledWith(supabase, "u1", "2026-08-01", "2026-08-02");
    vi.mocked(loadCalendar).mockRejectedValue(new Error("x"));
    await expect(read(["sport"], { source: "calendar", from: "2026-11-16", showWorkouts: false })).rejects.toBeInstanceOf(SourceError);
  });

  it("reads the moves of blocks by the day of the move, only for the calendar", async () => {
    const moves = fakeTable({ data: [{ moves: 3, blocks: { title: "Siłownia" } }, { moves: 1, blocks: { title: "Siłownia" } }, { moves: 2, blocks: { title: "Nauka" } }] });
    from.mockReturnValueOnce(moves);
    expect(texts((await load(["calendar"])).contexts[0])).toContain("Bloki przełożone na późniejszy dzień, liczone łącznie od początku, a nie z ostatnich dni: „Siłownia” co najmniej 4 razy, „Nauka” co najmniej 2 razy.");
    expect(from).toHaveBeenCalledWith("block_statuses");
    expect(moves.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(moves.gte).toHaveBeenCalledWith("moved_at", "2026-10-18T15:05:00.000Z");
    from.mockClear();
    await load(["projects", "sport"]);
    expect(from).not.toHaveBeenCalledWith("block_statuses");
    from.mockReturnValueOnce(fakeTable({ error: { message: "moves" } }));
    await expect(load(["calendar"])).rejects.toMatchObject({ source: "calendar" });
  });

  it("relates only sources that are included, although their data is already read", async () => {
    const days = ["10", "11", "12", "13", "14", "15"];
    vi.mocked(loadHabitsPage).mockResolvedValue(habitsData({ sleepLogs: days.map((x, i) => night(`2026-11-${x}`, "23:00", i < 3 ? "05:00" : "07:00")) }));
    vi.mocked(loadCalendar).mockResolvedValue({ ...calendarInput(days.map((x) => [x, `2026-11-${x}T10:00`, 60, "done"])), statusSince: TODAY, profile: await loadTripProfile(supabase, "u1") });
    expect((await load(["projects", "sleep"])).links).toEqual([]);
    expect((await load(["calendar", "habits"])).links).toEqual([]);
    expect((await load(["calendar", "sleep"])).links.map((f) => f.id)).toEqual(["X1"]);
  });

  it.each([[false, 4500], [true, 7000]])("each of nine full sources stays within its limit (deep: %s)", async (deep, total) => {
    const long = "Bardzo długa nazwa, która ma dokładnie tyle znaków, ile zmieści się w jednym tytule";
    const profile = await loadTripProfile(supabase, "u1");
    vi.mocked(loadCalendar).mockResolvedValue({
      ...calendarInput(many(37, (i) => i - 7).flatMap((i) => many(8, (h): Parameters<typeof calendarInput>[0][number] => [`${i}:${h}`, `${back(i)}T${String(7 + 2 * h).padStart(2, "0")}:00`, 45, i > 0 ? "done" : undefined, "work", long]))),
      statusSince: TODAY,
      profile,
    });
    vi.mocked(loadProjects).mockResolvedValue(projectsData({ projects: many(4, (i) => makeProject({ id: `p${i}`, title: long, due: addDays(TODAY, i), tasks: makeTasks(20, { title: long }) })) }));
    vi.mocked(loadSport).mockResolvedValue(sportData({ items: many(60, (i) => run(`r${i}`, back(i), { title: long, startMin: 420, distanceKm: 5, durationS: 1500 })) }));
    vi.mocked(loadHabitsPage).mockResolvedValue(
      habitsData({ habits: many(20, (i) => habit(`h${i}`, long)), checks: many(30, (i) => ({ habitId: "h0", date: back(i) })), sleepLogs: many(30, (i) => night(back(i), i % 2 ? "23:00" : "01:00", "07:00", long.repeat(3))) }),
    );
    const money = moneyData();
    vi.mocked(loadMoney).mockResolvedValue({ ...money, categories: many(40, (i) => ({ ...money.categories[0], id: `c${i}`, name: long })), limits: many(40, (i) => ({ categoryId: `c${i}`, month: "2026-11", amount: 1000 })) });
    vi.mocked(loadLearn).mockResolvedValue(learnData({ books: many(40, (i) => makeBook({ id: `b${i}`, title: long, author: long, status: "now" })) }));
    vi.mocked(loadFood).mockResolvedValue(foodData({ entries: many(30, (i) => entry(back(i), "br", "ow", 1, "eaten")) }));
    const trip = lisbon();
    vi.mocked(loadTravel).mockResolvedValue(travelData([{ ...trip, points: many(5, (i) => i + 1).flatMap((day) => many(12, (i) => ({ ...trip.points[0], id: `${day}:${i}`, day, title: long }))) }]));

    const { contexts, links } = await load(ALL, deep);
    expect(links.length).toBeGreaterThan(0);
    // The goal and the recipes, and the workouts after this week, come on top
    const extras: Partial<Record<SourceKey, number>> = { food: 2, sport: 1 };
    for (const c of contexts) {
      const own = texts(c).slice(0, texts(c).length - (extras[c.source] ?? 0));
      expect(own.join("").length, c.source).toBeLessThanOrEqual(total);
      expect(texts(c).join("").length, c.source).toBeLessThanOrEqual(total + 2500);
      expect(new Set(c.facts.map((f) => f.id)).size, c.source).toBe(c.facts.length);
    }
    expect(texts(contexts[0]).at(-1)).toMatch(/^Dalszych faktów nie ma tu/);
  });

  it("works without any source", async () => {
    expect(await load([])).toMatchObject({ header: "Dziś jest wtorek, 17 listopada 2026, godzina 16:05.", contexts: [], links: [] });
  });

  it("knows whether the app asks after a block, and asks by default", async () => {
    const asks = async () => (await load(["calendar"])).gapInput.calendar?.asksToConfirm;
    expect(await asks()).toBe(true);
    const profiles = fakeTable({ single: { confirm_ask: false } });
    from.mockImplementation(((name: string) => (name === "profiles" ? profiles : table)) as never);
    expect(await asks()).toBe(false);
    from.mockImplementation(() => table);
  });

  it("looks for what is missing only in the included sources, also when a read brought more", async () => {
    const given = async (...sources: SourceKey[]) => Object.entries((await load(sources)).gapInput).filter(([key, value]) => key !== "clock" && value !== null).map(([key]) => key);
    expect(await given("projects")).toEqual(["projects"]);
    expect(await given("sleep")).toEqual(["sleepLogs"]);
    expect(await given("habits", "calendar")).toEqual(["calendar", "habits"]);
    expect(await given("money")).toEqual([]);
  });

  it("a failed loader throws an error with the name of the source", async () => {
    vi.mocked(loadHabitsPage).mockRejectedValue(new Error("database"));
    const error = await load(["money", "sleep", "habits"]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SourceError);
    expect(error).toMatchObject({ source: "sleep", cause: new Error("database") });
  });

  it("failed project links stop the answer instead of giving 0 hours", async () => {
    from.mockReturnValueOnce(fakeTable({ error: { message: "links" } }));
    await expect(load(["projects"])).rejects.toMatchObject({ source: "projects" });
  });
});
