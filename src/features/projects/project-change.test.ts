import { describe, expect, it } from "vitest";

import type { Project, SeriesDay } from "./model";
import { leaveQuestion, milestoneStarts, newProjectChange, projectChange, type ProjectInput } from "./project-change";
import { DZIS, projekt, zadania } from "./test-data";

const TERAZ = { today: DZIS, nowMin: 980, timezone: "Europe/Warsaw", weekStart: "mon" as const };
const TERMIN = "2026-12-15";
const SERIA = { blockId: "s1", days: [2, 4], startMin: 1140, durationMin: 90, until: TERMIN, ended: false, firstDay: "2026-11-03" };
const PLAN = { days: [2, 4], startMin: 1140 };
const KAMIENIE = [
  { id: "m1", name: "Makiety Data Design", from: "2026-11-01", to: "2026-11-24" },
  { id: "m2", name: "Komponenty w kodzie", from: "2026-11-25", to: "2026-12-05" },
];
const wToku = (o: Partial<Project> = {}) => projekt({ title: "rhytm v3", start: "2026-11-01", due: TERMIN, series: SERIA, plan: PLAN, milestones: KAMIENIE, ...o });
const wstrzymany = (o: Partial<Project> = {}) => wToku({ status: "hold", series: null, plan: PLAN, ...o });
const dzien = (o: Partial<SeriesDay>): SeriesDay => ({ blockId: "s1", day: "2026-11-24", date: o.day ?? "2026-11-24", settled: false, foreign: 0, ...o });
const wartosci = (p: Project, o: Partial<ProjectInput> = {}): ProjectInput => ({
  title: p.title, areaId: p.areaId, status: p.status, start: p.start, due: p.due, repo: p.repo, description: p.description, planHours: p.planHours,
  series: p.series ? { days: p.series.days, startMin: p.series.startMin } : p.status === "wip" ? null : p.plan, milestones: p.milestones, ...o,
});
const edycja = (p: Project, o: Partial<ProjectInput> = {}, leave?: { closeOpen: boolean; removeCalendar: boolean }) =>
  projectChange(p, { kind: "edit", values: wartosci(p, o), leave }, TERAZ);
const stan = (p: Project, to: Project["status"], leave?: { closeOpen: boolean; removeCalendar: boolean }) => projectChange(p, { kind: "status", to, leave }, TERAZ);

const NOWA = { op: "series", start_local: "2026-11-17T19:00", duration_min: 90, days: [2, 4], until: TERMIN, timezone: "Europe/Warsaw", skip: [], from: null };
const KONIEC = { op: "end", now: "2026-11-17T16:20", origins: ["series", "project"], keep_foreign: true };
const KONIEC_SERII = { ...KONIEC, origins: ["series"], keep_foreign: false };

describe("wejście w „W toku”", () => {
  it("wznawia stały blok do terminu i liczy tempo od dziś", () => {
    expect(stan(wstrzymany(), "wip")).toEqual({
      change: { project: { status: "wip", finished_on: null, resumed_on: DZIS }, blocks: [NOWA], log: ["stan → w toku"] },
      lostTasks: 0,
      notice: null,
    });
  });

  it("start w przyszłości przestawia na dziś, dawnego nie rusza", () => {
    const planowany = wstrzymany({ status: "plan", start: "2027-01-05", due: "2027-02-15", plan: null });
    expect(stan(planowany, "wip").change).toMatchObject({ project: { start_on: DZIS }, blocks: [], log: ["start projektu → 17.11", "stan → w toku"] });
    expect(stan(wstrzymany(), "wip").change.project).not.toHaveProperty("start_on");
  });

  it("omija dni, w których zostało wystąpienie starej serii, i nie zaczyna od takiego", () => {
    const seriesDays = [
      dzien({ day: "2026-11-17", settled: true }),
      dzien({ day: "2026-12-01", foreign: 2 }),
      // przeniesione z czwartku na wtorek zajmuje oba dni
      dzien({ day: "2026-11-26", date: "2026-11-24", foreign: 1 }),
    ];
    const { change, lostTasks } = stan(wstrzymany({ seriesDays }), "wip");
    expect(change.blocks).toEqual([{ ...NOWA, start_local: "2026-11-19T19:00", skip: ["2026-11-17", "2026-11-24", "2026-11-26", "2026-12-01"] }]);
    expect(lostTasks).toBe(0);
  });

  it("po terminie nie zakłada serii i mówi o tym; ostatniego dnia jeszcze zakłada", () => {
    const po = stan(wstrzymany({ due: "2026-11-16" }), "wip");
    expect(po).toMatchObject({ change: { project: { status: "wip" }, blocks: [] }, notice: "termin-minal" });
    expect(stan(wstrzymany({ due: "2026-11-16", plan: null }), "wip").notice).toBeNull();
    expect(stan(wstrzymany({ due: DZIS }), "wip")).toMatchObject({ change: { blocks: [{ until: DZIS }] }, notice: null });
    // dzisiejsza godzina minęła, a jutro jest już po terminie
    expect(stan(wstrzymany({ due: DZIS, plan: { days: [2], startMin: 600 } }), "wip")).toMatchObject({ change: { blocks: [] }, notice: "termin-minal" });
  });

  it("bez terminu seria nie ma końca", () => {
    expect(stan(wstrzymany({ due: null }), "wip").change.blocks).toEqual([{ ...NOWA, until: null }]);
  });

  it("przywrócenie zakończonego czyści datę oddania i nie zakłada bloków", () => {
    const oddany = wToku({ status: "done", series: null, plan: null, finishedOn: "2026-11-10" });
    expect(stan(oddany, "wip").change).toEqual({ project: { status: "wip", finished_on: null, resumed_on: DZIS }, blocks: [], log: ["stan → w toku"] });
  });

  it("ten sam stan nic nie zapisuje", () => {
    expect(stan(wToku(), "wip")).toEqual({ change: {}, lostTasks: 0, notice: null });
  });
});

describe("wyjście, zakończenie i usunięcie", () => {
  it("wstrzymanie i „Planowany” kończą bloki projektu i pamiętają żywą serię", () => {
    for (const to of ["hold", "plan"] as const) {
      expect(stan(wToku(), to).change).toEqual({
        project: { status: to, finished_on: null, block_plan: PLAN },
        blocks: [KONIEC],
        log: [to === "hold" ? "stan → wstrzymany" : "stan → planowany"],
      });
      // seria usunięta w Kalendarzu: dawny zapamiętany termin znika
      expect(stan(wToku({ series: null, plan: PLAN }), to).change.project).toMatchObject({ block_plan: null });
    }
  });

  it("zgoda na bloki z Kalendarza usuwa je razem z tymi z obcym zadaniem", () => {
    expect(stan(wToku(), "hold", { closeOpen: false, removeCalendar: true }).change.blocks).toEqual([
      { ...KONIEC, origins: ["series", "project", "calendar"], keep_foreign: false },
    ]);
  });

  it("wstrzymany → planowany nie rusza bloków zostawionych w Kalendarzu", () => {
    expect(stan(wstrzymany(), "plan").change).toEqual({ project: { status: "plan", finished_on: null, block_plan: PLAN }, blocks: [], log: ["stan → planowany"] });
    // planowany może mieć bloki zadań, więc wstrzymanie je zwalnia
    expect(stan(wstrzymany({ status: "plan" }), "hold").change.blocks).toEqual([KONIEC]);
  });

  it("zakończenie zamyka zadania tylko na wybór", () => {
    const p = wToku({ tasks: [...zadania(14, { doneOn: "2026-11-10" }), ...zadania(10)] });
    expect(stan(p, "done").change).toEqual({
      project: { status: "done", finished_on: DZIS, block_plan: null },
      blocks: [KONIEC],
      log: ["projekt zakończony · 14/24 · pominięto 10"],
    });
    expect(stan(p, "done", { closeOpen: true, removeCalendar: false }).change).toMatchObject({ close_open: true, log: ["projekt zakończony · 24/24"] });
    expect(stan(wToku(), "done").change.log).toEqual(["projekt zakończony"]);
    // zgoda na zamknięcie zadań nie działa poza zakończeniem
    expect(stan(p, "hold", { closeOpen: true, removeCalendar: false }).change).not.toHaveProperty("close_open");
  });

  it("usunięcie kończy te same bloki", () => {
    expect(projectChange(wToku(), { kind: "delete" }, TERAZ)).toEqual({ change: { project: { deleted_at: "now" }, blocks: [KONIEC] }, lostTasks: 0, notice: null });
    expect(projectChange(wToku(), { kind: "delete", leave: { closeOpen: false, removeCalendar: true } }, TERAZ).change.blocks).toMatchObject([{ keep_foreign: false }]);
  });
});

describe("edycja stałego bloku", () => {
  it("sam termin przesuwa koniec serii, o ile Kalendarz go nie zmienił", () => {
    expect(edycja(wToku(), { due: "2027-01-10" }).change.blocks).toEqual([{ op: "until", block: "s1", until: "2027-01-10" }]);
    expect(edycja(wToku(), { due: null }).change.blocks).toEqual([{ op: "until", block: "s1", until: null }]);
    expect(edycja(wToku({ series: { ...SERIA, until: "2026-12-01" } }), { due: "2027-01-10" }).change.blocks).toEqual([]);
  });

  it("krótszy termin ucina też serię, która w Kalendarzu trwa dłużej albo bez końca", () => {
    for (const until of ["2027-03-01", null]) {
      const p = wToku({ series: { ...SERIA, until }, seriesDays: [dzien({ day: "2026-12-01", foreign: 2 }), dzien({ foreign: 1 })] });
      expect(edycja(p, { due: "2026-11-30" })).toMatchObject({ lostTasks: 2, change: { blocks: [{ op: "until", block: "s1", until: "2026-11-30" }] } });
      // sam opis nie skraca jej do terminu
      expect(edycja(p, { description: "x" }).change.blocks).toEqual([]);
    }
    // kończy się wcześniej niż nowy termin: zostaje
    expect(edycja(wToku({ series: { ...SERIA, until: "2026-11-26" } }), { due: "2026-11-30" }).change.blocks).toEqual([]);
  });

  it("termin przed pierwszym blokiem usuwa całą serię i mówi o tym", () => {
    const p = wToku({ series: { ...SERIA, firstDay: "2026-12-01" } });
    expect(edycja(p, { due: "2026-11-30" })).toMatchObject({ notice: "termin-minal", change: { blocks: [{ op: "until", block: "s1", until: "2026-11-30" }] } });
    // pierwszy blok jeszcze się mieści, seria już trwa albo jej blok jest rozliczony z góry
    expect(edycja(p, { due: "2026-12-01" }).notice).toBeNull();
    expect(edycja(wToku(), { due: "2026-11-18" }).notice).toBeNull();
    expect(edycja({ ...p, seriesDays: [dzien({ day: "2026-12-01", settled: true })] }, { due: "2026-11-30" }).notice).toBeNull();
  });

  it("krótszy termin liczy cudze zadania, które przepadną", () => {
    const p = wToku({
      seriesDays: [
        dzien({ day: "2026-11-24", foreign: 1 }),
        dzien({ day: "2026-12-01", foreign: 2 }),
        dzien({ day: "2026-12-08", foreign: 4, settled: true }),
        dzien({ day: "2026-12-10", foreign: 8, blockId: "dawny" }),
      ],
    });
    expect(edycja(p, { due: "2026-11-30" }).lostTasks).toBe(2);
    expect(edycja(p, { due: "2027-01-10" }).lostTasks).toBe(0);
  });

  it("inne dni, godzina albo długość zakładają serię od nowa, z zadaniami starej", () => {
    const nowa = { ...NOWA, from: "s1" };
    expect(edycja(wToku(), { series: { days: [5, 1], startMin: 1140 } }).change.blocks).toEqual([KONIEC_SERII, { ...nowa, days: [1, 5], start_local: "2026-11-20T19:00" }]);
    expect(edycja(wToku(), { series: { days: [2, 4], startMin: 1200 } }).change.blocks).toEqual([KONIEC_SERII, { ...nowa, start_local: "2026-11-17T20:00" }]);
    expect(edycja(wToku(), { planHours: 4 }).change.blocks).toEqual([KONIEC_SERII, { ...nowa, duration_min: 120 }]);
    // razem z terminem i startem w przyszłości
    expect(edycja(wToku(), { series: { days: [2, 4], startMin: 1200 }, due: "2027-01-10", start: "2026-12-01" }).change.blocks).toMatchObject([
      KONIEC_SERII,
      { start_local: "2026-12-01T20:00", until: "2027-01-10" },
    ]);
  });

  it("bez zmian w serii nie rusza bloków, także po zmianach w Kalendarzu", () => {
    expect(edycja(wToku(), { description: "Nowy opis" }).change.blocks).toEqual([]);
    expect(edycja(wToku({ series: { ...SERIA, startMin: 1200, durationMin: 60 } }), { title: "Inna nazwa" }).change.blocks).toEqual([]);
    expect(edycja(wToku({ series: null }), { planHours: 5 }).change.blocks).toEqual([]);
  });

  it("liczy zadania z dni, które wypadają, a rozliczonych dni nie dubluje", () => {
    const p = wToku({
      seriesDays: [
        dzien({ day: "2026-11-19", settled: true, foreign: 16 }),
        dzien({ day: "2026-11-24", foreign: 1 }),
        dzien({ day: "2026-11-26", foreign: 2 }),
        // zostało po wstrzymaniu; seria przejmuje zadania tylko z bieżącej
        dzien({ day: "2026-12-01", foreign: 4, blockId: "dawny" }),
      ],
    });
    const { change, lostTasks } = edycja(p, { series: { days: [2, 5], startMin: 1140 } });
    expect(lostTasks).toBe(2 + 4);
    expect(change.blocks![1]).toMatchObject({ skip: ["2026-11-19"] });
    // sama godzina: wszystkie dni zostają
    expect(edycja({ ...p, seriesDays: p.seriesDays.slice(0, 3) }, { series: { days: [2, 4], startMin: 1200 } }).lostTasks).toBe(0);
  });

  it("dzisiejszy blok, którego nowa godzina już minęła, przepada razem z zadaniem", () => {
    const p = wToku({ seriesDays: [dzien({ day: DZIS, foreign: 1 })] });
    expect(edycja(p, { series: { days: [2, 4], startMin: 900 } })).toMatchObject({ lostTasks: 1, change: { blocks: [KONIEC_SERII, { start_local: "2026-11-19T15:00" }] } });
  });

  it("wyłączenie zostawia wystąpienia z cudzymi zadaniami i nie pyta", () => {
    const p = wToku({ seriesDays: [dzien({ foreign: 3 })] });
    expect(edycja(p, { series: null })).toMatchObject({ lostTasks: 0, change: { blocks: [{ ...KONIEC_SERII, keep_foreign: true }], log: ["stałe bloki wyłączone"] } });
    // Zakończenie samo kończy stały blok, więc dziennik o nim nie mówi
    expect(edycja(p, { status: "done", series: null }).change.log!.join()).not.toContain("stałe bloki");
  });

  it("seria, która dobiegła końca, rusza od nowa po przesunięciu terminu, bez dni wstecz", () => {
    const zakonczona = (due: string, o: Partial<Project> = {}) => wToku({ due, series: { ...SERIA, until: due, ended: true }, ...o });
    // ostatni blok był dziś, termin jutro
    const dzis = zakonczona("2026-11-18", { seriesDays: [dzien({ day: DZIS, settled: true })] });
    expect(edycja(dzis, { due: "2027-01-10" })).toEqual({
      change: expect.objectContaining({ blocks: [{ ...NOWA, start_local: "2026-11-19T19:00", until: "2027-01-10", skip: [DZIS] }], log: ["termin projektu → 10.01"] }),
      lostTasks: 0,
      notice: null,
    });
    const dawno = zakonczona("2026-11-03");
    expect(edycja(dawno, { due: null }).change.blocks).toEqual([{ ...NOWA, until: null }]);
    expect(edycja(dawno, { due: "2027-01-10", series: { days: [3], startMin: 1140 } }).change.blocks).toMatchObject([{ op: "series", days: [3], from: null }]);
    // bez zmiany terminu i serii, po wyłączeniu i po skróceniu nie ma czego ruszać
    expect(edycja(dawno, { description: "Nowy opis" })).toMatchObject({ change: { blocks: [], log: ["zapisano dane projektu"] }, notice: null });
    expect(edycja(dawno, { series: null, due: "2027-01-10" }).change.blocks).toEqual([]);
    expect(edycja(dzis, { due: DZIS })).toMatchObject({ change: { blocks: [] }, notice: null });
  });

  it("wstrzymanie po terminie pamięta plan", () => {
    const p = wToku({ due: "2026-11-03", series: { ...SERIA, until: "2026-11-03", ended: true }, future: [{ blockId: "b", title: "B", taskTitle: null, date: "2026-11-20", startMin: 540, endMin: 600, origin: "calendar", foreign: false }] });
    expect(stan(p, "hold").change.project).toMatchObject({ block_plan: PLAN });
    expect(leaveQuestion(p, "hold")).toMatchObject({ series: false });
  });

  it("przy „W toku” zapamiętany plan znaczy „włączony”: zapisuje się włączenie, zmiana i wyłączenie", () => {
    const plan = (p: Project, o: Partial<ProjectInput>) => edycja(p, o).change.project!.block_plan;
    const wylaczony = wToku({ series: null, plan: null });
    expect(plan(wylaczony, { series: PLAN })).toEqual(PLAN);
    expect(plan(wToku(), { series: { days: [5, 1], startMin: 600 } })).toEqual({ days: [1, 5], startMin: 600 });
    expect(plan(wToku(), { series: null })).toBeNull();
    // także gdy seria dobiegła końca i w Kalendarzu nie ma czego ruszać
    const po = wToku({ due: "2026-11-03", series: { ...SERIA, until: "2026-11-03", ended: true } });
    expect(edycja(po, { series: null }).change).toMatchObject({ project: { block_plan: null }, blocks: [], log: ["stałe bloki wyłączone"] });
    // wznowienie z wyłączonym przełącznikiem
    expect(plan(wstrzymany(), { status: "wip", series: null })).toBeNull();
    for (const p of [wToku(), wylaczony, wToku({ series: null })]) {
      expect(edycja(p, { description: "x", due: "2027-01-10" }).change.project).not.toHaveProperty("block_plan");
    }
  });

  it("brak miejsca przed terminem nie kasuje zapamiętanego planu", () => {
    const p = wToku({ due: "2026-11-18" });
    const inny = { days: [5], startMin: 1140 };
    expect(edycja(p, { series: inny })).toMatchObject({ notice: "termin-minal", change: { project: { block_plan: inny } } });
    expect(stan(wstrzymany({ due: "2026-11-16" }), "wip").change.project).not.toHaveProperty("block_plan");
    expect(newProjectChange({ ...wartosci(p), series: inny }, TERAZ)).toMatchObject({ notice: "termin-minal", change: { project: { block_plan: inny } } });
  });

  it("seria bez miejsca przed terminem nie trafia do dziennika", () => {
    const p = wToku({ due: "2026-11-18", series: null });
    expect(edycja(p, { series: { days: [5], startMin: 1140 } })).toMatchObject({ change: { blocks: [], log: ["zapisano dane projektu"] }, notice: "termin-minal" });
  });

  it("włączenie w trakcie omija zostawione dni", () => {
    const p = wToku({ series: null, seriesDays: [dzien({ foreign: 3 })] });
    expect(edycja(p, { series: PLAN })).toMatchObject({ lostTasks: 0, change: { blocks: [{ ...NOWA, skip: ["2026-11-24"] }] } });
  });

  it("poza „W toku” termin tylko się zapamiętuje", () => {
    expect(edycja(wstrzymany(), { series: { days: [5, 1], startMin: 600 } }).change).toMatchObject({
      project: { block_plan: { days: [1, 5], startMin: 600 } },
      blocks: [],
      log: ["stałe bloki → pn i pt, 10:00"],
    });
    expect(edycja(wToku(), { status: "hold", series: null }).change).toMatchObject({ project: { block_plan: null }, blocks: [KONIEC] });
  });
});

describe("edycja reszty", () => {
  it("zapisuje pola i kamienie z pozycjami", () => {
    const p = wToku();
    const { change } = edycja(p, { areaId: "a2", repo: "r", description: "o", milestones: [{ id: null, name: "Telefon i wydanie", from: "2026-12-06", to: TERMIN }, KAMIENIE[0]] });
    expect(change.project).toEqual({ title: "rhytm v3", area_id: "a2", start_on: "2026-11-01", due_on: TERMIN, repo: "r", description: "o", plan_hours: 3 });
    expect(change.milestones).toEqual([
      { id: null, name: "Telefon i wydanie", start_on: "2026-12-06", end_on: TERMIN, position: 0 },
      { id: "m1", name: "Makiety Data Design", start_on: "2026-11-01", end_on: "2026-11-24", position: 1 },
    ]);
  });

  it("plan godzin obowiązuje od początku tygodnia, wcześniejsze zostają", () => {
    const p = wToku({ planHistory: [{ from: "2026-11-02", h: 8 }, { from: "2026-11-16", h: 3 }] });
    expect(edycja(p, { planHours: 5 }).change.project!.plan_history).toEqual([{ from: "2026-11-02", h: 8 }, { from: "2026-11-16", h: 5 }]);
    expect(projectChange(p, { kind: "edit", values: wartosci(p, { planHours: 5 }) }, { ...TERAZ, weekStart: "sun" }).change.project!.plan_history).toEqual([
      { from: "2026-11-02", h: 8 },
      { from: "2026-11-15", h: 5 },
    ]);
  });

  it("stan w oknie działa jak w menu, ale nie przestawia wpisanego startu", () => {
    const p = wstrzymany({ start: "2026-12-01" });
    expect(edycja(p, { status: "wip" }).change).toMatchObject({
      project: { status: "wip", resumed_on: DZIS, start_on: "2026-12-01" },
      blocks: [{ ...NOWA, start_local: "2026-12-01T19:00" }],
    });
    const zZadaniem = wToku({ tasks: zadania(1) });
    expect(edycja(zZadaniem, { status: "done", due: "2026-12-20" }, { closeOpen: true, removeCalendar: false }).change).toMatchObject({
      project: { status: "done", finished_on: DZIS, block_plan: null },
      close_open: true,
      blocks: [KONIEC],
      log: ["termin projektu → 20.12", "projekt zakończony · 1/1"],
    });
    // zapis zakończonego projektu nie zmienia daty oddania
    expect(edycja(wToku({ status: "done", series: null, finishedOn: "2026-11-10" }), { description: "x" }).change.project).not.toHaveProperty("finished_on");
  });

  it("dziennik ma teksty z makiety, w kolejności zdarzeń", () => {
    const { change } = edycja(wToku(), {
      title: "rhytm v4", start: "2026-11-03", due: null, planHours: 8, status: "hold", series: { days: [3], startMin: 1200 },
      milestones: [{ ...KAMIENIE[1], to: "2026-12-10" }, { id: null, name: "Telefon", from: "2026-12-11", to: TERMIN }],
    });
    expect(change.log).toEqual([
      "termin projektu → brak",
      "start projektu → 03.11",
      "nazwa → rhytm v4",
      "stan → wstrzymany",
      "plan czasu → 8 h/tydz.",
      "stałe bloki → śr, 20:00",
      "nowy kamień: Telefon",
      "usunięto kamień: Makiety Data Design",
      "kamień Komponenty → 25.11–10.12",
    ]);
    expect(edycja(wToku(), { description: "Nowy opis" }).change.log).toEqual(["zapisano dane projektu"]);
    // kamienie o tym samym pierwszym słowie mają w dzienniku całe nazwy
    const etapy = KAMIENIE.map((m, i) => ({ ...m, name: `Etap ${i + 1}` }));
    expect(edycja(wToku({ milestones: etapy }), { milestones: [etapy[0], { ...etapy[1], to: "2026-12-10" }] }).change.log).toEqual(["kamień Etap 2 → 25.11–10.12"]);
  });
});

describe("pytanie przed wyjściem", () => {
  const blok = (origin: "series" | "project" | "calendar", foreign = false) => ({ blockId: "b", title: "B", taskTitle: null, date: "2026-11-20", startMin: 540, endMin: 600, origin, foreign });

  it("nie pyta, gdy nie ma o co", () => {
    const p = wToku({ future: [blok("series"), blok("project")], tasks: zadania(2) });
    expect(leaveQuestion({ ...p, tasks: zadania(2, { doneOn: DZIS }) }, "done")).toBeNull();
    // otwarte zadania liczą się tylko przy zakończeniu
    for (const to of ["hold", "plan", "delete"] as const) expect(leaveQuestion(p, to)).toBeNull();
    expect(leaveQuestion(p, "done")).toEqual({ open: 2, calendar: 0, own: 1, series: true });
  });

  it("wystąpienie z obcym zadaniem liczy się jak blok z Kalendarza", () => {
    const p = wToku({ future: [blok("series", true), blok("project", true), blok("project"), blok("calendar"), blok("calendar", true)], series: null });
    expect(leaveQuestion(p, "hold")).toEqual({ open: 0, calendar: 4, own: 1, series: false });
  });

  it("nie pyta drugi raz o bloki zostawione przy wstrzymaniu", () => {
    const p = wstrzymany({ future: [blok("calendar")] });
    expect(leaveQuestion(p, "plan")).toBeNull();
    expect(leaveQuestion(p, "delete")).toMatchObject({ calendar: 1 });
  });
});

describe("nowy projekt", () => {
  const nowy = (o: Partial<ProjectInput> = {}) => newProjectChange({ ...wartosci(wToku()), milestones: [{ ...KAMIENIE[0], id: null, name: "Start" }], ...o }, TERAZ);

  it("„W toku” dostaje serię od razu, a planowany ją pamięta", () => {
    expect(nowy()).toEqual({ notice: null, change: {
      project: {
        title: "rhytm v3", area_id: "Własne", start_on: "2026-11-01", due_on: TERMIN, repo: "", description: "", plan_hours: 3,
        status: "wip", plan_history: [{ from: "2026-11-16", h: 3 }], resumed_on: DZIS, block_plan: PLAN,
      },
      milestones: [{ id: null, name: "Start", start_on: "2026-11-01", end_on: "2026-11-24", position: 0 }],
      blocks: [NOWA],
    } });
    expect(nowy({ start: "2026-11-24" }).change.blocks).toEqual([{ ...NOWA, start_local: "2026-11-24T19:00" }]);
    expect(nowy({ status: "plan", due: DZIS, series: { days: [3], startMin: 1140 } })).toMatchObject({ change: { project: { block_plan: { days: [3] } }, blocks: [] }, notice: null });
    expect(nowy({ series: null })).toMatchObject({ change: { blocks: [] }, notice: null });
    expect(nowy({ due: DZIS, series: { days: [3], startMin: 1140 } })).toMatchObject({ change: { blocks: [] }, notice: "termin-minal" });
  });
});

describe("początki kamieni", () => {
  const kiedy = (ends: string[], start: string | null) => milestoneStarts(ends.map((to, i) => ({ name: `K${i}`, to })), start).map((m) => [m.from, m.to]);

  it("dzień po poprzednim, pierwszy od startu", () => {
    expect(kiedy(["2026-12-08", "2027-01-12"], "2026-11-24")).toEqual([["2026-11-24", "2026-12-08"], ["2026-12-09", "2027-01-12"]]);
  });

  it("nigdy nie zaczyna się po swoim końcu", () => {
    expect(kiedy(["2026-12-08", "2026-12-01", "2026-12-20"], "2026-12-10")).toEqual([["2026-12-08", "2026-12-08"], ["2026-12-01", "2026-12-01"], ["2026-12-02", "2026-12-20"]]);
    expect(kiedy(["2026-12-08"], null)).toEqual([["2026-12-08", "2026-12-08"]]);
  });
});
