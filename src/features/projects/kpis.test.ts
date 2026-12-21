import { describe, expect, it } from "vitest";

import { portfolioKpis, projectKpis } from "./kpis";
import { makeProject, makeTasks, PROJECTS, projectsData, TODAY } from "./test-data";

const lines = (k: { name: string; value: string; text: string; textEnd?: string; bad?: boolean }[]) =>
  k.map((x) => [x.name, x.value, x.text + (x.textEnd ?? ""), x.bad ?? false]);

describe("kpis", () => {
  it("portfolio gives the numbers of the mockup", () => {
    expect(lines(portfolioKpis(projectsData()))).toEqual([
      ["Projekty w toku", "4", "2 na czas", false],
      ["Zagrożone projekty", "1", "Projekt z baz danych — drony, opóźnienie 11 dni", true],
      ["Najbliższy termin", "3 dni", "Projekt z baz danych — drony, 20.11", false],
      ["Zadania w tym tygodniu", "4 z 9", "zostało 5 do niedzieli", false],
    ]);
  });

  it("portfolio without projects", () => {
    expect(lines(portfolioKpis(projectsData({ projects: [] })))).toEqual([
      ["Projekty w toku", "0", "0 na czas", false],
      ["Zagrożone projekty", "0", "wszystko na czas", false],
      ["Najbliższy termin", "—", "brak terminów", false],
      ["Zadania w tym tygodniu", "0 z 0", "nic na ten tydzień", false],
    ]);
  });

  it("project gives the numbers of the mockup", () => {
    expect(lines(projectKpis(PROJECTS[0], projectsData()))).toEqual([
      ["Zrobione zadania", "14 z 24", "zostało 10", false],
      ["Kondycja", "Na czas", "prognoza końca 28.11", false],
      ["Termin", "15.12", "za 28 dni", false],
      ["Czas w tym tygodniu", "2:30 z 8 h", "zostało 5:30 h", false],
    ]);
  });

  it("an empty planned project says so instead of numbers", () => {
    const [done, cond, due] = projectKpis({ ...PROJECTS[5], tasks: [], due: null }, projectsData());
    expect([done.text, cond.value, cond.text, due.value, due.text]).toEqual(["brak zadań", "—", "projekt planowany", "—", "bez terminu"]);
  });

  it("young, at risk, ready and finished", () => {
    const of = (x: Parameters<typeof projectKpis>[0]) => lines(projectKpis(x, projectsData()));
    expect(of(PROJECTS.find((p) => p.id === "cl")!)[1]).toEqual(["Kondycja", "Za wcześnie", "ocena od 21.11", false]);
    expect(of(PROJECTS.find((p) => p.id === "dr")!)[1]).toEqual(["Kondycja", "Zagrożony", "prognoza końca 01.12", true]);
    expect(of({ ...PROJECTS[0], tasks: makeTasks(2, { doneOn: "2026-11-16" }) })[1]).toEqual(["Kondycja", "Gotowy", "można zakończyć", false]);
    expect(of({ ...PROJECTS[0], status: "done", finishedOn: TODAY }).slice(0, 3)).toEqual([
      ["Zrobione zadania", "14 z 24", "10 pominiętych", false],
      ["Kondycja", "Oddany", "oddany 17.11", false],
      ["Termin", "15.12", "28 dni przed czasem", false],
    ]);
  });

  it("relative due dates, a reached plan and no NaN without dates, tasks and blocks", () => {
    expect([TODAY, "2026-11-18", "2026-11-16"].map((due) => projectKpis({ ...PROJECTS[0], due }, projectsData())[2].text)).toEqual(["dziś", "za 1 dzień", "1 dzień po terminie"]);
    expect(projectKpis({ ...PROJECTS[0], status: "done", finishedOn: null }, projectsData())[2].text).toBe("oddany");
    expect(projectKpis({ ...PROJECTS[0], weeks: [{ from: "2026-11-16", done: 600 }] }, projectsData())[3].text).toBe("plan osiągnięty");
    for (const status of ["plan", "wip", "hold", "done"] as const) {
      expect(JSON.stringify(projectKpis(makeProject({ status }), projectsData()))).not.toMatch(/NaN|undefined|Infinity|null/);
      expect(JSON.stringify(portfolioKpis(projectsData({ projects: [makeProject({ status })] })))).not.toMatch(/NaN|undefined|Infinity|null dni/);
    }
  });
});
