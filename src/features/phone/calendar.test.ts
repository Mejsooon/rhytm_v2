import { beforeEach, expect, it, vi } from "vitest";

const loaders = vi.hoisted(() => ({ calendar: vi.fn(), modules: vi.fn(), renewals: vi.fn(), terms: vi.fn(), trips: vi.fn() }));
vi.mock("@/features/calendar/load-calendar", async (original) => ({
  minutesNow: (await original<typeof import("@/features/calendar/load-calendar")>()).minutesNow,
  loadCalendar: loaders.calendar,
  loadCalendarProfile: async () => ({ timezone: "Europe/Warsaw", clock: "24", weekStart: "mon", currency: "zł" }),
  loadRenewals: loaders.renewals,
  loadTerms: loaders.terms,
  loadPageDates: async () => [],
}));
vi.mock("@/features/calendar/settings", () => ({ loadCalendarSettings: async () => ({ showSport: true, showRenewals: true, showPages: false, autoRoutines: true }) }));
vi.mock("@/features/modules/load-modules", () => ({ loadModules: loaders.modules }));
vi.mock("@/features/habits/load-habits", () => ({ loadBlockHabits: async () => ({ habits: [], checks: new Map([["h1", new Set(["2026-12-24"])]]), progress: [] }) }));
vi.mock("@/features/projects/load-calendar-projects", () => ({
  loadCalendarProjects: async () => ({ blockProjects: new Map([["b1", { id: "p1", title: "rhytm v3" }]]), projectTasks: new Map([["pt1", { milestone: null, project: { id: "p1", title: "rhytm v3" } }]]) }),
}));
vi.mock("@/features/travel/load-travel", () => ({ loadTripEvents: loaders.trips }));

import { loadPhoneCalendar } from "./calendar";

const NOW = new Date("2026-12-24T09:00:00Z");
const DECEMBER = { from: "2026-11-17", to: "2027-01-28" };
const MARCH = { from: "2026-02-15", to: "2026-04-28" };

const client = ({ consent = true, blocks = 1, error = null as { message: string } | null } = {}) =>
  ({
    from: (table: string) => ({
      select: () => ({
        eq: () =>
          table === "profiles"
            ? { maybeSingle: async () => ({ data: error ? null : { health_consent: consent }, error }) }
            : { limit: async () => ({ data: Array.from({ length: blocks }, () => ({ id: "b1" })), error: null }) },
      }),
    }),
  }) as never;

const block = { id: "b1", title: "Nauka", category_id: "c1", start_local: "2026-12-25T10:00:00", duration_min: 60, recurrence: null, note: null, remind: true };
const training = { id: "s1", date: "2026-12-26", startMin: 1020, durationMin: 60, kind: "session", done: false };

beforeEach(() => {
  vi.clearAllMocks();
  loaders.calendar.mockResolvedValue({ categories: [], blocks: [block], exceptions: [], tasks: [], statuses: [], statusSince: "2026-10-01", sport: [training], timezone: "Europe/Warsaw" });
  loaders.modules.mockResolvedValue(["pieniadze", "nauka", "podroze"]);
  loaders.renewals.mockResolvedValue({ items: [{ rowId: "r1", fieldId: "shown" }, { rowId: "r2", fieldId: "hidden" }], sources: [{ fieldId: "shown", shown: true }, { fieldId: "hidden", shown: false }] });
  loaders.terms.mockResolvedValue([]);
  loaders.trips.mockResolvedValue({ context: {}, trips: [], events: [{ date: "2026-12-27", startMin: 600, endMin: 660 }, { date: "2026-12-27", startMin: null, endMin: null }], skips: { t1: [{ key: "b:b1:2026-12-25" }, { key: "t:w1:2026-12-26" }] } });
});

it("answers with data that survives JSON", async () => {
  const answer = await loadPhoneCalendar(client(), "u1", DECEMBER, NOW);
  expect(JSON.parse(JSON.stringify(answer))).toMatchObject({
    today: "2026-12-24",
    layers: { showSport: true, showRenewals: true, showPages: false },
    checks: [["h1", ["2026-12-24"]]],
    taskProjects: { pt1: "rhytm v3" },
    blockProjects: { b1: { id: "p1" } },
    renewals: [{ rowId: "r1" }],
    trips: { skips: [{ key: "b:b1:2026-12-25", tripId: "t1", categoryId: "c1" }, { key: "t:w1:2026-12-26" }] },
    busy: [
      { day: "2026-12-25", startMin: 600, endMin: 660 },
      { day: "2026-12-26", startMin: 1020, endMin: 1080 },
      { day: "2026-12-27", startMin: 600, endMin: 660 },
    ],
  });
});

it("knows what is taken this week also when another month is open", async () => {
  const answer = await loadPhoneCalendar(client(), "u1", MARCH, NOW);
  expect(loaders.calendar).toHaveBeenCalledTimes(2);
  expect(answer.occurrences).toEqual([]);
  expect(answer.busy).toHaveLength(3);
});

it("does not read modules that are off and does not fall with trips", async () => {
  loaders.modules.mockResolvedValue([]);
  await loadPhoneCalendar(client(), "u1", DECEMBER, NOW);
  for (const loader of [loaders.renewals, loaders.terms, loaders.trips]) expect(loader).not.toHaveBeenCalled();
  loaders.modules.mockResolvedValue(["podroze"]);
  loaders.trips.mockRejectedValue(new Error("timeout"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  await expect(loadPhoneCalendar(client(), "u1", DECEMBER, NOW)).resolves.toMatchObject({ trips: null });
});

it("sends no training without the health consent and does not guess the consent", async () => {
  await expect(loadPhoneCalendar(client({ consent: false }), "u1", DECEMBER, NOW)).resolves.toMatchObject({ hasHealth: false, sport: [], trips: { skips: [{ key: "b:b1:2026-12-25" }] } });
  await expect(loadPhoneCalendar(client({ error: { message: "timeout" } }), "u1", DECEMBER, NOW)).rejects.toThrow("timeout");
});
