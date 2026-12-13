import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { ensureProjects } = vi.hoisted(() => ({ ensureProjects: vi.fn() }));
vi.mock("./ensure-projects", () => ({ ensureProjects }));

import { loadProjectCount, loadProjectOptions, loadProjects } from "./load-projects";
import { projectChange } from "./project-change";

// Wtorek, 13:00 w Warszawie; tydzień od poniedziałku 16.11
const DZIS = "2026-11-17";
const P = "a1000000-0000-4000-8000-000000000001";
const PLAN = { days: [2, 4], startMin: 1140 };
const INNY = "a1000000-0000-4000-8000-000000000002";

const wierszProjektu = (o = {}) => ({
  id: P, title: "rhytm", area_id: "wlasne", status: "wip", start_on: null, due_on: "2026-12-15", finished_on: null, resumed_on: null, repo: "", description: "",
  plan_hours: 8, plan_history: [{ from: "2026-11-02", h: 8 }], block_plan: null, color: 2, updated_at: "2026-11-16T10:00:00.123456+00:00", project_milestones: [], ...o,
});
const wiersz = wierszProjektu;
const zadanie = (id: string, o = {}) => ({
  id, project_id: P, milestone_id: null, title: `Zadanie ${id}`, status: "todo", priority: "mid", due_on: null, done_on: null, note: "", updated_at: "2026-11-16T10:00:00+00:00", ...o,
});
const raz = (id: string, start: string, o = {}) => ({ id, title: "rhytm", category_id: null, start_local: `${start}:00`, duration_min: 120, recurrence: null as object | null, note: null, remind: true, ...o });
// Wtorki i czwartki o 19:00, do terminu projektu
const seria = (id = "s", rec = {}, o = {}) => raz(id, "2026-11-03T19:00", { recurrence: { freq: "custom", byWeekday: [2, 4], until: "2026-12-15", ...rec }, ...o });
const naLiscie = (id: string, block_id: string, occurrence_date: string, project_task_id: string | null = null) => ({
  id, block_id, occurrence_date, project_task_id, title: id, done: false, done_at: null, due_date: occurrence_date, position: 0,
});
const decyzja = (block_id: string, occurrence_date: string, status = "done") => ({ block_id, occurrence_date, status });
const odwolane = (block_id: string, occurrence_date: string) => ({ block_id, occurrence_date, kind: "cancelled", new_start_local: null, new_duration_min: null, new_title: null });
const przeniesione = (block_id: string, occurrence_date: string, start: string) => ({ ...odwolane(block_id, occurrence_date), kind: "modified", new_start_local: `${start}:00` });

let tabele: Record<string, ReturnType<typeof fakeTable>>;
const supabase = { from: (t: string) => tabele[t] } as never;
const dane = (tabela: string, ...data: object[]) => (tabele[tabela] = fakeTable({ data }));
// Pierwszy odczyt: od początku okna; drugi: pod oryginalną datą przeniesionych wystąpień
const dwaOdczyty = (tabela: string, zOkna: object[], sprzedOkna: object[]) => {
  const odczyty = [zOkna, sprzedOkna].map((data) => fakeTable({ data }));
  Object.defineProperty(tabele, tabela, { get: () => odczyty.shift() });
};
const bloki = (...pary: [origin: string, blok: object][]) => dane("project_blocks", ...pary.map(([origin, blocks]) => ({ project_id: P, origin, blocks })));
const projekt = async (id?: string) => (await loadProjects(supabase, "u1", id)).projects[0];

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-11-17T12:00:00Z"), toFake: ["Date"] });
  ensureProjects.mockReset().mockResolvedValue(true);
  tabele = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw", week_start: "mon", clock: "24", block_status_since: "2026-11-01" } }),
    project_log: fakeTable({ data: [], count: 0 }),
  };
  dane("project_areas", { id: "studia", name: "Studia" }, { id: "wlasne", name: "Własne" });
  dane("projects", wiersz());
  for (const t of ["project_tasks", "project_blocks", "block_exceptions", "block_statuses", "tasks", "blocks"]) dane(t);
});
afterEach(() => vi.useRealTimers());

describe("loadProjects: projekt", () => {
  it("składa profil, obszary, projekt z kamieniami i zadaniami; updatedAt co do mikrosekundy", async () => {
    dane("projects", wiersz({ block_plan: { days: [2], startMin: 600 }, project_milestones: [{ id: "m", name: "Makiety", start_on: "2026-11-01", end_on: "2026-11-24" }] }));
    dane("project_tasks", zadanie("a", { milestone_id: "m", status: "done", done_on: "2026-11-16", priority: "hi" }));
    const d = await loadProjects(supabase, "u1");
    expect(d).toMatchObject({ today: DZIS, nowMin: 780, clock: "24", weekStart: "mon", lastAreaId: "wlasne" });
    expect(d.areas.map((a) => a.name)).toEqual(["Studia", "Własne"]);
    expect(d.projects[0]).toMatchObject({
      title: "rhytm", due: "2026-12-15", planHours: 8, color: 2, plan: { days: [2], startMin: 600 }, series: null, updatedAt: "2026-11-16T10:00:00.123456+00:00",
      milestones: [{ id: "m", name: "Makiety", from: "2026-11-01", to: "2026-11-24" }],
      tasks: [{ id: "a", milestoneId: "m", status: "done", doneOn: "2026-11-16", priority: "hi", block: null }],
      weeks: [{ from: "2026-11-16", done: 0 }], log: [],
    });
    expect(tabele.project_tasks.is).toHaveBeenCalledWith("deleted_at", null);
  });

  it("1500 zadań wchodzi w całości", async () => {
    const wszystkie = Array.from({ length: 1500 }, (_, i) => zadanie(`z${i}`));
    tabele.project_tasks = fakeTable({ pages: [wszystkie.slice(0, 1000), wszystkie.slice(1000)] });
    expect((await projekt()).tasks).toHaveLength(1500);
  });

  it("strona projektu: 6 tygodni, najnowsze wpisy dziennika i liczba wszystkich", async () => {
    tabele.project_log = fakeTable({ data: [{ day: DZIS, text: "nowszy" }, { day: DZIS, text: "starszy" }], count: 1200 });
    const p = await projekt(P);
    expect([p.weeks.length, p.weeks[0].from, p.weeks[5].from]).toEqual([6, "2026-10-12", "2026-11-16"]);
    expect([p.log.map((l) => l.text), p.logCount]).toEqual([["nowszy", "starszy"], 1200]);
    expect(tabele.projects.eq).toHaveBeenCalledWith("id", P);
  });

  it("nieistniejący projekt i adres, który nie jest id, dają pustą listę", async () => {
    dane("projects");
    expect((await loadProjects(supabase, "u1", P)).projects).toEqual([]);
    expect((await loadProjects(supabase, "u1", "abc")).projects).toEqual([]);
  });

  it("niezałożony moduł i błąd odczytu rzucają", async () => {
    tabele.tasks = fakeTable({ error: { message: "x" } });
    await expect(projekt()).rejects.toThrow("x");
    ensureProjects.mockResolvedValue(false);
    await expect(projekt()).rejects.toThrow();
    await expect(loadProjectCount(supabase, "u1")).rejects.toThrow();
  });
});

describe("loadProjects: czas", () => {
  it("liczy zrobione i częściowe pełną długością, zaplanowane i pominięte nie; także w zakończonym projekcie", async () => {
    dane("projects", wiersz({ status: "done", finished_on: DZIS }));
    bloki(["calendar", raz("a", "2026-11-16T08:00")], ["project", raz("b", "2026-11-17T09:00")], ["project", raz("c", "2026-11-17T11:00")], ["project", raz("d", "2026-11-18T09:00")]);
    dane("block_statuses", decyzja("a", "2026-11-16"), decyzja("b", DZIS, "partial"), decyzja("c", DZIS, "missed"));
    const p = await projekt();
    expect(p.weeks).toEqual([{ from: "2026-11-16", done: 240 }]);
    expect(p.doneWeek.map((b) => [b.date, b.startMin, b.endMin])).toEqual([["2026-11-16", 480, 600], [DZIS, 540, 660]]);
  });

  it("blok przeniesiony na inny dzień liczy się pod nową datą, także z dnia sprzed okna", async () => {
    bloki(["series", seria()]);
    dane("block_exceptions", przeniesione("s", "2026-11-05", "2026-11-16T10:00"));
    dwaOdczyty("block_statuses", [], [decyzja("s", "2026-11-05")]);
    expect((await projekt()).doneWeek).toEqual([{ key: "s:2026-11-05", title: "rhytm", date: "2026-11-16", startMin: 600, endMin: 720 }]);
  });

  it.each([
    ["mon", "2026-10-26", 60, "2026-11-02", 120],
    ["sun", "2026-10-25", 0, "2026-11-01", 180],
  ])("niedziela i poniedziałek starszego tygodnia, tydzień od %s", async (week_start, t1, min1, t2, min2) => {
    tabele.profiles = fakeTable({ single: { timezone: "Europe/Warsaw", week_start, clock: "24", block_status_since: "2026-10-01" } });
    bloki(["project", raz("nd", "2026-11-01T10:00", { duration_min: 60 })], ["project", raz("pn", "2026-11-02T10:00")]);
    dane("block_statuses", decyzja("nd", "2026-11-01"), decyzja("pn", "2026-11-02"));
    const { weeks } = await projekt(P);
    expect(weeks.filter((w) => w.from === t1 || w.from === t2)).toEqual([{ from: t1, done: min1 }, { from: t2, done: min2 }]);
    expect(weeks.reduce((suma, w) => suma + w.done, 0)).toBe(180);
  });
});

describe("loadProjects: przyszłe bloki", () => {
  it("serie 28 dni w przód, jednorazowe bez limitu; bez zaczętych, rozliczonych i odwołanych", async () => {
    dane("projects", wiersz({ due_on: null }));
    bloki(["series", seria("s", { until: undefined })], ["project", raz("daleko", "2027-06-01T10:00")], ["calendar", raz("trwa", "2026-11-17T12:30")]);
    dane("block_exceptions", odwolane("s", "2026-11-19"));
    dane("block_statuses", decyzja("s", "2026-11-24"));
    const { future } = await projekt();
    expect(future.map((b) => b.date)).toEqual([DZIS, "2026-11-26", "2026-12-01", "2026-12-03", "2026-12-08", "2026-12-10", "2026-12-15", "2027-06-01"]);
    expect(future[0]).toEqual({ blockId: "s", title: "rhytm", taskTitle: null, date: DZIS, startMin: 1140, endMin: 1260, origin: "series", foreign: false });
  });

  it("zadanie projektu daje tytuł, zadanie spoza projektu daje foreign", async () => {
    dane("project_tasks", zadanie("a"));
    bloki(["project", raz("b", "2026-11-18T09:00")]);
    dane("tasks", naLiscie("obce", "b", "2026-11-18"), naLiscie("w", "b", "2026-11-18", "a"));
    expect((await projekt()).future[0]).toMatchObject({ taskTitle: "Zadanie a", foreign: true });
  });
});

describe("loadProjects: blok zadania", () => {
  beforeEach(() => void dane("project_tasks", zadanie("a")));

  it("own tylko w jednorazowym bloku projektu bez innych zadań", async () => {
    const blok = async (origin: string, b: object, ...inne: object[]) => {
      bloki([origin, b]);
      dane("tasks", naLiscie("w", "b", "2026-11-19", "a"), ...inne);
      return (await projekt()).tasks[0].block;
    };
    const jednorazowy = raz("b", "2026-11-19T09:00");
    expect(await blok("project", jednorazowy)).toEqual({ blockId: "b", rowId: "w", date: "2026-11-19", startMin: 540, endMin: 660, own: true });
    expect((await blok("project", jednorazowy, naLiscie("obce", "b", "2026-11-19")))?.own).toBe(false);
    expect((await blok("project", jednorazowy, naLiscie("drugie", "b", "2026-11-19", "b")))?.own).toBe(false);
    expect((await blok("calendar", jednorazowy))?.own).toBe(false);
    expect((await blok("series", seria("b")))?.own).toBe(false);
  });

  it("najbliższe przyszłe wystąpienie, także dalej niż 28 dni i w bloku przypiętym do innego projektu; minione nie", async () => {
    bloki(["project", raz("miniony", "2026-11-16T09:00")], ["calendar", seria("s", { until: undefined })]);
    dane("tasks", naLiscie("w1", "miniony", "2026-11-16", "a"));
    expect((await projekt(P)).tasks[0].block).toBeNull();
    dane("tasks", naLiscie("w1", "miniony", "2026-11-16", "a"), naLiscie("w2", "s", "2027-01-19", "a"));
    expect((await projekt(P)).tasks[0].block).toMatchObject({ rowId: "w2", date: "2027-01-19" });
    dane("blocks", raz("cudzy", "2026-11-20T09:00"));
    dane("tasks", naLiscie("w2", "s", "2027-01-19", "a"), naLiscie("w3", "cudzy", "2026-11-20", "a"));
    const { block, future } = (await projekt(P)).tasks[0];
    expect(block).toMatchObject({ rowId: "w3", date: "2026-11-20", own: false });
    // Wszystkie przyszłe od najbliższego: usunięcie zadania zwalnia każdy
    expect(future.map((b) => b.rowId)).toEqual(["w3", "w2"]);
  });
});

describe("loadProjects: stały blok", () => {
  const stala = async () => (await projekt()).series;
  // Przy „W toku” zapamiętany plan znaczy „włączony”
  const wiersz = (o = {}) => wierszProjektu({ block_plan: PLAN, ...o });
  beforeEach(() => void dane("projects", wiersz()));
  const obce = (...dni: string[]) => dane("tasks", ...dni.map((d) => naLiscie(`obce-${d}`, "s", d)));

  it("z Kalendarza, razem ze zmianami zrobionymi tam; usunięta tam albo poza „W toku” → null", async () => {
    expect(await stala()).toBeNull();
    bloki(["series", seria("s", {}, { start_local: "2026-11-03T18:00:00", duration_min: 90 })], ["calendar", seria("reczna", {}, { start_local: "2026-11-10T08:00:00" })]);
    expect(await stala()).toEqual({ blockId: "s", days: [2, 4], startMin: 1080, durationMin: 90, until: "2026-12-15", ended: false, firstDay: "2026-11-03" });
    dane("projects", wiersz({ status: "hold" }));
    expect(await stala()).toBeNull();
  });

  it("kilka żywych → najnowsza; seria, która dopiero ruszy, też jest żywa", async () => {
    bloki(["series", seria("stara")], ["series", seria("nowa", {}, { start_local: "2026-12-01T19:00:00" })]);
    expect((await stala())?.blockId).toBe("nowa");
  });

  it("dobiegła do terminu projektu → ended; kończąca się kiedy indziej → null; żywa wygrywa", async () => {
    dane("projects", wiersz({ due_on: "2026-11-13" }));
    bloki(["series", seria("s", { until: "2026-11-13" })]);
    expect(await stala()).toMatchObject({ blockId: "s", until: "2026-11-13", ended: true });
    // Ostatnie wystąpienie przeniesione na później niczego nie zmienia
    dane("block_exceptions", przeniesione("s", "2026-11-12", "2026-11-20T10:00"));
    expect((await stala())?.ended).toBe(true);
    bloki(["series", seria("s", { until: "2026-11-13" })], ["series", seria("zywa", {}, { start_local: "2026-10-01T19:00:00" })]);
    expect(await stala()).toMatchObject({ blockId: "zywa", ended: false });
    bloki(["series", seria("s", { until: "2026-11-11" })]);
    expect(await stala()).toBeNull();
    // Termin jeszcze przed nami, ale ostatni blok już był
    dane("projects", wiersz({ due_on: "2026-11-18" }));
    dane("block_exceptions");
    dane("block_statuses", decyzja("s", DZIS));
    bloki(["series", seria("s", { until: "2026-11-18" })]);
    expect((await stala())?.ended).toBe(true);
  });

  it("wyłączony przełącznik zostaje wyłączony, choć wisi wystąpienie z cudzym zadaniem, a dłuższy termin nie przywraca serii", async () => {
    // Po wyłączeniu kilka dni temu: ostatni dzień zostaje przez cudze zadanie, resztę odwołano
    dane("projects", wiersz({ due_on: "2026-11-19", block_plan: null }));
    bloki(["series", seria("s", { until: "2026-11-19" })]);
    dane("block_exceptions", odwolane("s", DZIS));
    obce("2026-11-19");
    const { projects: [p], ...t } = await loadProjects(supabase, "u1");
    expect(p.series).toBeNull();
    expect(projectChange(p, { kind: "edit", values: { ...p, series: null, due: "2027-01-10" } }, t).change.blocks).toEqual([]);
    // To samo, gdy cudze zadanie usunięto w Kalendarzu
    dane("tasks");
    expect(await stala()).toBeNull();
  });

  it("seria do terminu, której zostały tylko odwołane dni, jest żywa, a dłuższy termin ją przedłuża", async () => {
    dane("projects", wiersz({ due_on: "2026-11-19", block_plan: PLAN }));
    bloki(["series", seria("s", { until: "2026-11-19" })]);
    dane("block_exceptions", odwolane("s", DZIS), odwolane("s", "2026-11-19"));
    const { projects: [p], ...t } = await loadProjects(supabase, "u1");
    expect(p.series).toMatchObject({ blockId: "s", ended: false });
    expect(projectChange(p, { kind: "edit", values: { ...p, due: "2027-01-10" } }, t).change.blocks).toEqual([{ op: "until", block: "s", until: "2027-01-10" }]);
  });

  it("żywa seria z samymi cudzymi zadaniami zostaje żywa, także skrócona w Kalendarzu", async () => {
    bloki(["series", seria("s", { until: "2026-11-19" })]);
    obce(DZIS, "2026-11-19");
    expect(await stala()).toMatchObject({ blockId: "s", ended: false });
  });
});

describe("loadProjects: seriesDays", () => {
  it("rozliczone, zaczęte i z cudzym zadaniem, bez limitu dni, z każdej serii i w każdym stanie projektu", async () => {
    dane("projects", wiersz({ status: "hold" }));
    bloki(["series", seria("s", { until: undefined })], ["series", seria("dawna", { until: "2026-11-12" })], ["calendar", seria("k", { until: undefined })]);
    dwaOdczyty("block_statuses", [decyzja("s", "2026-11-19")], []);
    dane("block_exceptions", przeniesione("dawna", "2026-11-12", "2026-11-20T10:00"), przeniesione("s", "2026-11-26", "2026-11-17T08:00"), odwolane("s", "2026-12-01"));
    dwaOdczyty(
      "tasks",
      [
        naLiscie("o1", "s", "2027-01-19"), naLiscie("o2", "s", "2027-01-19"), naLiscie("swoje", "s", "2027-01-21", "a"), naLiscie("odwolane", "s", "2026-12-01"),
        naLiscie("minione", "s", "2026-11-16"), naLiscie("kalendarz", "k", "2026-11-24"),
      ],
      [naLiscie("o3", "dawna", "2026-11-12")],
    );
    expect((await projekt()).seriesDays).toEqual([
      { blockId: "s", day: "2026-11-19", date: "2026-11-19", settled: true, foreign: 0 },
      { blockId: "s", day: "2026-11-26", date: DZIS, settled: true, foreign: 0 },
      { blockId: "s", day: "2027-01-19", date: "2027-01-19", settled: false, foreign: 2 },
      { blockId: "dawna", day: "2026-11-12", date: "2026-11-20", settled: false, foreign: 1 },
    ]);
  });

  it("dzisiejsze wystąpienie wchodzi, gdy już się zaczęło", async () => {
    bloki(["series", seria("s", {}, { start_local: "2026-11-03T13:00:00" })]);
    expect((await projekt()).seriesDays).toEqual([{ blockId: "s", day: DZIS, date: DZIS, settled: true, foreign: 0 }]);
    bloki(["series", seria("s", {}, { start_local: "2026-11-03T13:01:00" })]);
    expect((await projekt()).seriesDays).toEqual([]);
  });
});

describe("loadProjectCount i loadProjectOptions", () => {
  it("licznik to wszystkie żywe, lista: w toku przed planowanymi", async () => {
    tabele.projects = fakeTable({ count: 8 });
    expect(await loadProjectCount(supabase, "u1")).toBe(8);
    dane("projects", { id: INNY, title: "Plan", status: "plan", color: 1 }, { id: P, title: "Toku", status: "wip", color: 0 });
    expect((await loadProjectOptions(supabase, "u1")).map((p) => p.title)).toEqual(["Toku", "Plan"]);
    expect(tabele.projects.in).toHaveBeenCalledWith("status", ["wip", "plan"]);
  });
});
