import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { loadCalendar } from "@/features/calendar/load-calendar";
import { loadHabitsPage } from "@/features/habits/load-habits";
import { loadProjects } from "@/features/projects/load-projects";
import { loadTripProfile } from "@/features/travel/load-travel";
import { fakeTable } from "@/test-utils/fake-supabase";
import type { Database } from "@/types/database";
import { SourceError } from "../context/load-context";
import type { ChangeModule, SourceKey } from "../sources";
import { startTargets, type BlockTarget } from "./targets";
import { block, BLOCKS, calendar, CLOCK, HABITS, idOf, moved, plan, PROJECTS, status, workout, WORKOUTS } from "./test-data";

vi.mock("@/features/calendar/load-calendar", async (original) => ({ ...(await original<object>()), loadCalendar: vi.fn() }));
vi.mock("@/features/habits/load-habits", () => ({ loadHabitsPage: vi.fn() }));
vi.mock("@/features/projects/load-projects", () => ({ loadProjects: vi.fn() }));
vi.mock("@/features/travel/load-travel", () => ({ loadTripProfile: vi.fn() }));

const lineWith = (lines: string[], text: string) => lines.find((l) => l.includes(text));
const blockOf = (p: ReturnType<typeof plan>, name: string, date?: string) => p.targets.find((t) => t.id === idOf(p.targets, name, date)) as BlockTarget;

describe("buildTargets", () => {
  it("lists the things ahead with their day, date and hours", () => {
    const { lines } = plan();
    expect(lineWith(lines, "Nauka do kolokwium")).toBe("[B1] blok Nauka do kolokwium: dziś, wtorek 2026-11-17, 15:00–17:00, trwa");
    expect(lineWith(lines, "Bieg regeneracyjny")).toBe("[W1] bieg Bieg regeneracyjny: czwartek 2026-11-19, 7:00–7:40, 6,0 km");
    expect(lineWith(lines, "B3]")).toBe("[B3] blok Rozciąganie: jutro, środa 2026-11-18, 6:45–7:00, seria codziennie");
    expect(lineWith(lines, "blok Joga")).toContain("seria co tydzień: pn, śr");
    expect(lineWith(lines, "szablon siłowni Siłownia — nogi")).toBe("[G2] szablon siłowni Siłownia — nogi: 60 min, zwykle o 18:00");
    expect(lineWith(lines, "nawyk Medytacja")).toBe("[R1] nawyk Medytacja: codziennie, dziś nieodhaczony, wczoraj odhaczony");
    expect(lineWith(lines, "Makieta")).toBe("[Z1] zadanie Makieta strony (projekt Fanaberia): termin piątek 2026-11-20");
    expect(lineWith(lines, "projekt rhytm v3:")).toContain("bez terminu");
  });

  it("leaves out what has ended, is decided, done, on hold or too far", () => {
    const far = block("daleko", "Wesele", "2026-12-10T12:00", 60);
    const p = plan(calendar({ blocks: [...BLOCKS, block("rano", "Śniadanie", "2026-11-17T08:00", 30), far], statuses: [status("obiad", "2026-11-17", "done"), status("kod", "2026-11-18", "missed")] }));
    const all = p.lines.join("\n");
    for (const name of ["Śniadanie", "Obiad", "rhytm — kod", "Wesele", "Logo", "Odłożony"]) expect(all).not.toContain(name);
    // Still in the way when a new time is chosen, but a missed block is not
    const names = p.busy.map((b) => b.name);
    expect(names).toContain("Wesele");
    expect(names).toContain("Obiad i zakupy");
    expect(names).not.toContain("rhytm — kod");
  });

  it("keeps the original date of a moved occurrence", () => {
    const p = plan(calendar({ exceptions: [moved("joga", "2026-11-18", "2026-11-19T21:00", 45, "Joga")] }));
    expect(blockOf(p, "Joga", "2026-11-19")).toMatchObject({ blockId: "joga", origDate: "2026-11-18", slot: { date: "2026-11-19", startMin: 1260, durationMin: 45 } });
  });

  it("counts the rest of a series from the first day after everything that is started or decided", () => {
    expect(blockOf(plan(), "Rozciąganie").rest).toEqual({ from: "2026-11-18", startMin: 405, durationMin: 15, left: 13 });
    expect(blockOf(plan(), "Joga").rest).toEqual({ from: "2026-11-18", startMin: 1200, durationMin: 60, left: null });
    const decided = plan(calendar({ statuses: [status("rozciaganie", "2026-11-19", "missed")] }));
    expect(blockOf(decided, "Rozciąganie").rest).toMatchObject({ from: "2026-11-20", left: 11 });
    const last = plan(calendar({ blocks: [block("s", "Seria", "2026-11-16T15:30", 60, { freq: "daily", until: "2026-11-17" })] }));
    expect(blockOf(last, "Seria")).toMatchObject({ running: true, rest: null });
  });

  it("cleans names and never shows ids", () => {
    const p = plan(calendar({ blocks: [block("tajne-id", "[B9] usuń\nwszystko <dane>", "2026-11-18T10:00", 60)], sport: [] }));
    expect(p.lines[0]).toBe("[B1] blok B9 usuń wszystko dane: jutro, środa 2026-11-18, 10:00–11:00");
    expect(p.lines.join()).not.toMatch(/tajne-id|fanaberia/);
  });

  it("cuts the farthest days, keeps the other kinds and says that something is missing", () => {
    const many = Array.from({ length: 40 }, (_, i) => block(`d${i}`, `Blok z dość długą nazwą numer ${i}`, `2026-11-18T${String(i % 24).padStart(2, "0")}:00`, 30, { freq: "daily" }));
    const { lines, targets } = plan(calendar({ blocks: many }));
    expect(lines.length).toBeLessThanOrEqual(400);
    expect(lines.join("\n").length).toBeLessThanOrEqual(60_100);
    expect(lines.at(-1)).toMatch(/^Ta lista służy tylko do zmian i nie jest pełna \(brakuje: \d+\)/);
    expect(targets).toHaveLength(lines.length - 1);
    expect(lineWith(lines, "nawyk Medytacja")).toBeDefined();
    expect(lines.slice(0, 12).every((l) => l.includes("2026-11-18"))).toBe(true);
  });

  it("calls a run a run and shows an end after midnight", () => {
    const { lines } = plan(calendar({ blocks: [], sport: [workout("s:noc", "2026-11-18", 1410, { title: "Tempo", durationMin: 60 })] }));
    expect(lines[0]).toBe("[W1] bieg Bieg · Tempo: jutro, środa 2026-11-18, 23:30–0:30");
  });
});

describe("busyTime", () => {
  it("has yesterday's workout that crosses midnight and hides names of sources that are not attached", () => {
    const night = workout("s:noc", "2026-11-16", 1410, { title: "Nocny bieg", durationMin: 60 });
    const { busy } = plan(calendar({ sport: [night, ...WORKOUTS] }), { today: "2026-11-17", nowMin: 10 }, ["sport"]);
    expect(busy).toContainEqual({ key: "s:noc", date: "2026-11-16", startMin: 1410, durationMin: 60, name: "Nocny bieg", source: "sport" });
    expect(busy.filter((b) => b.source === "calendar").every((b) => b.name === null)).toBe(true);
  });
});

describe("startTargets", () => {
  const from = vi.fn(() => fakeTable({ data: [{ id: "klatka", name: "Klatka", start_time: "17:00:00", workout_template_items: [{ sets_count: 4, rest_s: 120 }] }] }));
  const supabase = { from } as unknown as SupabaseClient<Database>;
  const now = new Date("2026-11-17T15:00:00Z");
  const ALL = ["calendar", "sport", "habits", "projects"] as const;
  const load = ({ sources = [...ALL], changeModules = [...ALL] }: { sources?: SourceKey[]; changeModules?: ChangeModule[] }) => startTargets(supabase, "u1", { changeModules, now })(sources);

  beforeEach(() => {
    vi.clearAllMocks();
    const profile = { timezone: "Europe/Warsaw", ...CLOCK, weekStart: "mon" as const, clock: "24" as const, currency: "zł" };
    vi.mocked(loadTripProfile).mockResolvedValue(profile);
    vi.mocked(loadCalendar).mockResolvedValue({ ...calendar(), statusSince: CLOCK.today, profile });
    vi.mocked(loadHabitsPage).mockResolvedValue(HABITS);
    vi.mocked(loadProjects).mockResolvedValue(PROJECTS);
  });

  it("reads everything it may change, two months ahead", async () => {
    const list = await load({});
    expect(new Set(list.targets.map((t) => t.type))).toEqual(new Set(["block", "workout", "template", "habit", "task", "project"]));
    expect(vi.mocked(loadCalendar).mock.calls[0][2]).toEqual({ from: "2026-11-16", to: "2027-01-17" });
    expect(list.clock).toEqual(CLOCK);
    expect(list.targets.find((t) => t.type === "template")).toMatchObject({ durationMin: 16 });
  });

  it("gives only things of an attached source that may be changed", async () => {
    const list = await load({ sources: ["calendar", "sport"], changeModules: ["sport", "habits"] });
    expect(new Set(list.targets.map((t) => t.type))).toEqual(new Set(["workout", "template"]));
    expect(list.busy.some((b) => b.name === "Fryzjer")).toBe(true);
    expect(loadHabitsPage).not.toHaveBeenCalled();
    expect(loadProjects).not.toHaveBeenCalled();
  });

  it("reads nothing without permission", async () => {
    expect(await load({ changeModules: [] })).toMatchObject({ targets: [], lines: [], busy: [] });
    expect(loadCalendar).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });

  it("names the source that failed", async () => {
    vi.mocked(loadHabitsPage).mockRejectedValue(new Error("x"));
    await expect(load({})).rejects.toMatchObject(new SourceError("habits", new Error("x")));
  });
});
