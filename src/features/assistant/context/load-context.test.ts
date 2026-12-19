import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { loadCalendar } from "@/features/calendar/load-calendar";
import { loadHabitsPage } from "@/features/habits/load-habits";
import { loadMoney } from "@/features/money/load-money";
import { moneyData } from "@/features/money/test-data";
import { loadProjects } from "@/features/projects/load-projects";
import { projectsData } from "@/features/projects/test-data";
import { loadSport } from "@/features/sport/load-sport";
import { sportData } from "@/features/sport/sport-test-data";
import { loadTripProfile } from "@/features/travel/load-travel";
import { fakeTable } from "@/test-utils/fake-supabase";
import type { Database } from "@/types/database";
import { loadContext, SourceError } from "./load-context";
import { calendarInput, habitsData, night, texts, TODAY } from "./test-data";

vi.mock("@/features/calendar/load-calendar", async (original) => ({ ...(await original<object>()), loadCalendar: vi.fn() }));
vi.mock("@/features/habits/load-habits", () => ({ loadHabitsPage: vi.fn() }));
vi.mock("@/features/money/load-money", () => ({ loadMoney: vi.fn() }));
vi.mock("@/features/projects/load-projects", () => ({ loadProjects: vi.fn() }));
vi.mock("@/features/sport/load-sport", () => ({ loadSport: vi.fn() }));
vi.mock("@/features/food/load-food", () => ({ loadFood: vi.fn() }));
vi.mock("@/features/learn/load-learn", async (original) => ({ readAllPages: (await original<typeof import("@/features/learn/load-learn")>()).readAllPages, loadLearn: vi.fn() }));
vi.mock("@/features/travel/load-travel", () => ({ loadTravel: vi.fn(), loadTripProfile: vi.fn() }));

const now = new Date("2026-11-17T15:05:00Z");
const table = fakeTable();
const from = vi.fn(() => table);
const supabase = { from } as unknown as SupabaseClient<Database>;
const load = (sources: Parameters<typeof loadContext>[2], deep = false) => loadContext(supabase, "u1", sources, { deep, now });

beforeEach(() => {
  vi.clearAllMocks();
  const profile = { timezone: "Europe/Warsaw", today: TODAY, nowMin: 965, weekStart: "mon" as const, clock: "24" as const, currency: "zł" };
  vi.mocked(loadTripProfile).mockResolvedValue(profile);
  vi.mocked(loadCalendar).mockResolvedValue({ ...calendarInput([["x", "2026-11-16T10:00", 90, "done"]]), profile });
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
    expect(texts(contexts[0])).toContain("Projekt „rhytm v3”: w ostatnich 14 dniach 1:30 h w zrobionych blokach z 16 h planu (8 h tygodniowo).");
  });

  it("relates only sources that are included, although their data is already read", async () => {
    const days = ["10", "11", "12", "13", "14", "15"];
    vi.mocked(loadHabitsPage).mockResolvedValue(habitsData({ sleepLogs: days.map((x, i) => night(`2026-11-${x}`, "23:00", i < 3 ? "05:00" : "07:00")) }));
    vi.mocked(loadCalendar).mockResolvedValue({ ...calendarInput(days.map((x) => [x, `2026-11-${x}T10:00`, 60, "done"])), profile: await loadTripProfile(supabase, "u1") });
    expect((await load(["projects", "sleep"])).links).toEqual([]);
    expect((await load(["calendar", "habits"])).links).toEqual([]);
    expect((await load(["calendar", "sleep"])).links.map((f) => f.id)).toEqual(["X1"]);
  });

  it("works without any source", async () => {
    expect(await load([])).toEqual({ header: "Dziś jest wtorek, 17 listopada 2026, godzina 16:05.", contexts: [], links: [] });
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
