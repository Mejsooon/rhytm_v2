import { describe, expect, it } from "vitest";

import type { Readout } from "@/features/learn/model";
import {
  axisPct,
  burndown,
  condition,
  conditionTip,
  currentMilestone,
  deadlines,
  filterAreas,
  milestoneState,
  planFor,
  portfolioReadout,
  projectAxis,
  projectReadout,
  timeline,
  timelineAxis,
  timelineMonths,
  weekTasks,
  type Project,
} from "./model";
import { DZIS, OBSZARY, PROJEKTY, projectsData, projekt, zadania, zadanie } from "./test-data";

const karty = (r: Readout[]) => r.map((x) => `${x.k}: ${[x.v, x.u].filter(Boolean).join(" ")} | ${x.d}${x.dEnd ?? ""} | ${x.sub}`);
const wiersze = (r: Readout) => r.rows.map((x) => `${x.k}: ${x.v}`);
const p = (id: string) => PROJEKTY.find((x) => x.id === id)!;
const kond = (x: Project) => condition(x, DZIS);
const zamien = (id: string, o: Partial<Project>) => projectsData({ projects: PROJEKTY.map((x) => (x.id === id ? { ...x, ...o } : x)) });
const pusty = projekt({ title: "Pusty" });

describe("kondycja", () => {
  it("rhytm v3: na czas, prognoza 28.11", () => {
    const c = kond(p("v3"));
    expect(c).toEqual({
      key: "ok", label: "Na czas", tempo: 6.5, closed: 13, span: 14, from: "2026-11-01", open: 10, done: 14, total: 24,
      forecast: "2026-11-28", slack: 17, evalOn: null,
    });
    expect(conditionTip(c, p("v3"), DZIS)).toBe("Tempo z ostatnich 14 dni: 6,5 zad./tydz. · zostało 10 · prognoza 28.11 · termin 15.12 · zapas 17 dni");
  });

  it("drony: zagrożony, brakuje 11 dni", () => {
    const c = kond(p("dr"));
    expect(c).toMatchObject({ key: "risk", label: "Zagrożony", tempo: 1, closed: 2, open: 2, forecast: "2026-12-01", slack: -11 });
    expect(conditionTip(c, p("dr"), DZIS)).toContain("prognoza 01.12 · termin 20.11 · brakuje 11 dni");
  });

  it("młody projekt: za wcześnie, ale po terminie wygrywa", () => {
    const c = kond(p("cl"));
    expect(c).toMatchObject({ key: "new", label: "Za wcześnie", forecast: null, slack: null, evalOn: "2026-11-21" });
    expect(conditionTip(c, p("cl"), DZIS)).toBe("Za mało dni, żeby ocenić tempo. Kondycję policzymy 21.11, 7 dni po starcie. Zostało 5 · termin 10.01.");
    expect(kond({ ...p("cl"), due: "2026-11-16" })).toMatchObject({ key: "late", label: "Po terminie", evalOn: null });
    // w dniu terminu jeszcze nie jest po terminie
    expect(kond({ ...p("cl"), due: DZIS }).key).toBe("new");
  });

  it("okno: 7 dni wystarcza do oceny, najwyżej 14, dziś dolicza, ale nie obniża", () => {
    const od = (start: string, doneOn: string[] = []) =>
      kond(projekt({ start, due: "2027-01-31", tasks: [...zadania(2), ...doneOn.map((d, i) => zadanie({ id: `d${i}`, doneOn: d }))] }));
    expect(od("2026-11-11")).toMatchObject({ key: "new", span: 6 });
    expect(od("2026-11-10")).toMatchObject({ key: "risk", span: 7, evalOn: null });
    expect(od("2026-10-28").span).toBe(14);
    expect(od("2026-10-28", ["2026-11-02", "2026-11-03"]).closed).toBe(1);
    expect(od("2026-11-10", ["2026-11-10", DZIS])).toMatchObject({ span: 7, closed: 2, tempo: 2, key: "ok" });
    expect(od(DZIS, [DZIS])).toMatchObject({ key: "new", span: 1, tempo: 7 });
  });

  it("wznowienie późniejsze niż start wygrywa, wcześniejsze zadania się nie liczą", () => {
    const x = projekt({ start: "2026-09-01", resumedOn: "2026-11-12", due: "2026-12-20", tasks: [...zadania(3), zadanie({ id: "a", doneOn: "2026-11-11" }), zadanie({ id: "b", doneOn: "2026-11-12" })] });
    expect(kond(x)).toMatchObject({ from: "2026-11-12", closed: 1, key: "new", evalOn: "2026-11-19" });
    expect(conditionTip(kond(x), x, DZIS)).toContain("7 dni po wznowieniu");
    expect(kond({ ...x, start: "2026-11-13" }).from).toBe("2026-11-13");
  });

  it("3 dni przed terminem jeszcze na czas, 2 już nie; bez tempa nie ma prognozy", () => {
    // 2 zamknięte i 2 otwarte w 14 dni: prognoza 01.12
    const x = (due: string) => kond({ ...p("dr"), due });
    expect(x("2026-12-04")).toMatchObject({ key: "ok", slack: 3 });
    expect(x("2026-12-03")).toMatchObject({ key: "risk", slack: 2 });
    const bez = projekt({ start: "2026-10-01", due: "2026-12-20", tasks: zadania(2) });
    expect(kond(bez)).toMatchObject({ key: "risk", tempo: 0, forecast: null, slack: null });
    expect(conditionTip(kond(bez), bez, DZIS)).toContain("prognoza brak (tempo 0) · termin 20.12 · bez prognozy");
  });

  it("wszystko zrobione: gotowy, także po terminie i w pierwszym tygodniu", () => {
    const gotowy = projekt({ start: "2026-10-01", due: "2026-11-10", tasks: zadania(2, { doneOn: "2026-11-09" }) });
    expect(kond(gotowy)).toMatchObject({ key: "all", label: "Gotowy", forecast: null });
    expect(kond({ ...gotowy, start: DZIS, due: "2026-12-31" }).key).toBe("all");
  });

  it("bez oceny: wstrzymany, planowany, bez terminu, bez zadań", () => {
    const tip = (x: Project) => [kond(x).key, kond(x).label, conditionTip(kond(x), x, DZIS)];
    expect(tip(p("lr"))).toEqual(["none", "—", "Wstrzymany — kondycji nie liczymy, bloki w Kalendarzu są zwolnione."]);
    expect(tip(p("ns"))).toEqual(["none", "—", "Planowany — kondycję policzymy od startu 05.01."]);
    expect(tip(projekt({ status: "plan", start: "2026-11-01" }))[2]).toBe("Planowany — kondycję policzymy po „Zacznij teraz”.");
    expect(tip(projekt({ status: "plan" }))[2]).toBe("Planowany, bez dat — dodaj start i termin.");
    expect(tip(pusty)[2]).toBe("Bez terminu — dodaj termin, żeby rhytm policzył kondycję.");
    expect(tip(projekt({ due: "2026-11-01" }))).toEqual(["none", "—", "Brak zadań — dodaj je na stronie projektu, żeby policzyć tempo."]);
  });

  it("oddany: z wynikiem, gdy coś pominięto; przejęty nie ma daty ani zadań", () => {
    const x: Project = { ...p("v3"), status: "done", finishedOn: DZIS };
    expect(kond(x)).toMatchObject({ key: "done", label: "Oddany · 14/24", forecast: null });
    expect(conditionTip(kond(x), x, DZIS)).toBe("Oddany 17.11 · 14/24 zadań zamkniętych, pominięte: 10.");
    expect(kond(p("v2")).label).toBe("Oddany");
    const przejety = projekt({ status: "done" });
    expect([kond(przejety).label, conditionTip(kond(przejety), przejety, DZIS)]).toEqual(["Oddany", "Oddany."]);
  });
});

describe("tydzień i plan", () => {
  it("zrobione z zaplanowanych, razem z zaległymi", () => {
    expect(["v3", "dr", "fb", "cl"].map((id) => weekTasks(p(id), DZIS, "mon"))).toEqual([
      { done: 1, planned: 3 }, { done: 1, planned: 3 }, { done: 2, planned: 3 }, { done: 0, planned: 0 },
    ]);
  });

  it("od niedzieli tydzień to 15–21.11", () => {
    const x = projekt({ tasks: [zadanie({ id: "a", doneOn: "2026-11-15" }), zadanie({ id: "b", due: "2026-11-22" }), zadanie({ id: "c", due: "2026-11-21" })] });
    expect(weekTasks(x, DZIS, "sun")).toEqual({ done: 1, planned: 2 });
    expect(weekTasks(x, DZIS, "mon")).toEqual({ done: 0, planned: 2 });
  });

  it("plan z tygodnia, w którym obowiązywał", () => {
    const x = projekt({ planHours: 8, planHistory: [{ from: "2026-10-19", h: 4 }, { from: "2026-11-09", h: 8 }] });
    expect(["2026-10-12", "2026-10-19", "2026-11-02", "2026-11-09", "2026-11-16"].map((od) => planFor(x, od))).toEqual([null, 240, 240, 480, 480]);
  });
});

describe("kamienie", () => {
  const kamien = (id: string, from: string, to: string) => ({ id, name: id, from, to });

  it("bieżący pomija skończony i pusty miniony", () => {
    expect(currentMilestone(p("v3"), DZIS)?.id).toBe("m1");
    const x = projekt({
      milestones: [kamien("skonczony", "2026-10-01", "2026-10-10"), kamien("pusty", "2026-10-11", "2026-10-20"), kamien("teraz", "2026-10-21", "2026-11-30")],
      tasks: [zadanie({ milestoneId: "skonczony", doneOn: "2026-10-09" })],
    });
    expect(currentMilestone(x, DZIS)?.id).toBe("teraz");
    // zaległy z otwartym zadaniem dalej jest bieżący
    expect(currentMilestone({ ...x, tasks: [zadanie({ milestoneId: "pusty" })] }, DZIS)?.id).toBe("pusty");
    // zrobiony przed swoim końcem też jest pomijany, pusty i nieskończony nie
    const przed = { ...x, milestones: [kamien("zrobiony", "2026-11-01", "2026-11-30"), kamien("nastepny", "2026-12-01", "2026-12-10")], tasks: [zadanie({ milestoneId: "zrobiony", doneOn: DZIS })] };
    expect(currentMilestone(przed, DZIS)?.id).toBe("nastepny");
    expect(currentMilestone(pusty, DZIS)).toBeNull();
  });

  it("stany jak w makiecie, „niepełny” w zakończonym projekcie", () => {
    const stany = (x: Project) => x.milestones.map((m) => milestoneState(x, m, DZIS));
    expect(stany(p("v3"))).toEqual([
      { done: 6, total: 8, label: "w toku" }, { done: 6, total: 9, label: "zaczęty" }, { done: 2, total: 7, label: "planowany" },
    ]);
    expect(stany({ ...p("v3"), status: "done" }).map((s) => s.label)).toEqual(["niepełny", "niepełny", "niepełny"]);
    const x = projekt({ milestones: [kamien("a", "2026-11-01", "2026-11-16"), kamien("b", "2026-11-17", "2026-11-17")], tasks: [zadanie({ milestoneId: "b", doneOn: DZIS })] });
    expect(stany(x).map((s) => s.label)).toEqual(["po terminie", "zrobiony"]);
  });

  it("oś projektu: kamień po terminie ją wydłuża, bez dat jej nie ma", () => {
    expect(projectAxis(p("v3"))).toEqual({ from: "2026-11-01", to: "2026-12-15" });
    expect(projectAxis({ ...p("v3"), due: "2026-12-01" })).toEqual({ from: "2026-11-01", to: "2026-12-15" });
    expect([projectAxis(pusty), projectAxis(projekt({ start: DZIS })), projectAxis(projekt({ due: DZIS }))]).toEqual([null, null, null]);
    // termin przed startem: osi nie ma, chyba że sięga do późniejszego kamienia
    const odwrotny = projekt({ start: "2026-11-10", due: "2026-11-09", tasks: zadania(1) });
    expect(projectAxis(odwrotny)).toBeNull();
    expect(projectAxis({ ...odwrotny, milestones: [kamien("a", "2026-11-01", "2026-11-05")] })).toBeNull();
    expect(projectAxis({ ...odwrotny, milestones: [kamien("a", "2026-11-11", "2026-11-12")] })).toEqual({ from: "2026-11-10", to: "2026-11-12" });
    expect(projectReadout(odwrotny, projectsData())[2].sub).toBe("start 10.11");
    expect(JSON.stringify(projectReadout(odwrotny, projectsData()))).not.toMatch(/NaN|Infinity|null dni/);
    const os = { from: "2026-11-01", to: "2026-11-10" };
    expect([axisPct(os, "2026-10-01"), axisPct(os, "2026-11-01"), axisPct(os, "2026-11-05", 1), axisPct(os, "2026-11-10", 1), axisPct(os, "2026-12-01")]).toEqual([0, 0, 50, 100, 100]);
  });
});

describe("terminy", () => {
  it("pięć najbliższych jak w makiecie", () => {
    expect(deadlines(projectsData()).map((x) => [x.date, x.title, x.sub, x.days, x.projectId])).toEqual([
      ["2026-11-18", "Projekty", "zadanie · rhytm v3 · blok jutro 9:00", 1, "v3"],
      ["2026-11-20", "Projekt z baz danych — drony", "termin projektu · zostały 2 zadania", 3, "dr"],
      ["2026-11-22", "Ustawienia i kosz", "zadanie · rhytm v3 · blok pt. 20.11 9:00", 5, "v3"],
      ["2026-11-24", "Makiety Data Design", "kamień · rhytm v3 · 6/8", 7, "v3"],
      ["2026-11-30", "Strona Fanaberia", "termin projektu · zostały 2 zadania", 13, "fb"],
    ]);
  });

  it("tylko projekty w toku, bez minionych, zrobionych i powtórki terminu projektu", () => {
    const x = projekt({
      due: "2026-11-20",
      milestones: [
        { id: "k", name: "Ostatni", from: DZIS, to: "2026-11-20" },
        { id: "z", name: "Zrobiony", from: DZIS, to: "2026-11-19" },
      ],
      tasks: [zadanie({ id: "a", title: "Dziś", due: DZIS }), zadanie({ id: "b", due: "2026-11-16" }), zadanie({ id: "c", milestoneId: "z", due: "2026-11-18", doneOn: DZIS })],
    });
    const nazwy = (...projects: Project[]) => deadlines(projectsData({ projects })).map((d) => d.title);
    expect(nazwy(x)).toEqual(["Dziś", "Projekt"]);
    expect(nazwy({ ...x, status: "plan" }, { ...x, status: "hold" }, { ...x, status: "done" }, pusty)).toEqual([]);
  });
});

describe("oś czasu", () => {
  const wiersz = (o: Partial<Project>) => timeline(projectsData({ projects: [projekt({ tasks: zadania(1), ...o })] }), null)[0];

  it("4 miesiące od bieżącego", () => {
    expect(timelineAxis(DZIS)).toEqual({ from: "2026-11-01", to: "2027-02-28" });
    expect(timelineMonths(DZIS).map((m) => [m.label, Math.round(m.left)])).toEqual([["lis", 0], ["gru", 25], ["sty 2027", 51], ["lut", 77]]);
  });

  it("kolejność, obszar i podpis z makiety", () => {
    expect(timeline(projectsData(), null).map((r) => r.project.id)).toEqual(["dr", "fb", "v3", "cl", "ns"]);
    expect(timeline(projectsData(), "Studia").map((r) => r.project.id)).toEqual(["dr"]);
    const v3 = timeline(projectsData(), null)[2];
    expect(v3.tip).toBe("01.11 → 15.12 · 14/24 zadań · prognoza 28.11 · na czas · kamienie: 24.11, 05.12, 15.12");
    expect(v3.bar).toMatchObject({ left: 0, cutStart: false, cutEnd: false });
    expect([v3.fill, v3.milestones.length, v3.over]).toEqual([58, 3, null]);
    expect(timeline(projectsData(), null).map((r) => r.tip.split(" · ").slice(2, 4).join(" · "))).toEqual([
      "prognoza 01.12 · zagrożony", "prognoza 26.11 · na czas", "prognoza 28.11 · na czas", "za wcześnie na ocenę · kamienie: 10.01", "planowany",
    ]);
  });

  it("ucina po obu stronach i pokazuje opóźnienie", () => {
    const r = wiersz({ start: "2026-09-01", due: "2027-06-30" });
    expect(r.bar).toEqual({ left: 0, width: 100, cutStart: true, cutEnd: true });
    const drony = timeline(projectsData(), "Studia")[0];
    expect(drony.bar).toMatchObject({ left: 0, cutStart: true, cutEnd: false });
    expect(drony.over!.left).toBeCloseTo(drony.bar!.width);
    expect(drony.over!.left + drony.over!.width).toBeCloseTo(drony.forecast!);
    // cały poza osią: pasek zostaje w jej granicach
    expect(wiersz({ start: "2027-05-01", due: "2027-06-01" }).bar).toMatchObject({ left: 99, width: 1 });
    expect(wiersz({ start: "2026-05-01", due: "2026-06-01" }).bar).toMatchObject({ left: 0, width: 1 });
  });

  it("bez dat nie ma paska, tylko powód", () => {
    expect([wiersz({}), wiersz({ status: "plan" }), wiersz({ due: "2026-12-01" })].map((r) => [r.bar, r.none])).toEqual([
      [null, "bez terminu"], [null, "bez dat · dodaj start i termin"], [null, "bez startu"],
    ]);
    expect(wiersz({}).tip).toBe("Brak dat — nie ma paska na osi.");
  });
});

describe("spalanie", () => {
  it("początek, dni ze zmianą i dziś", () => {
    const b = burndown(p("v3"), DZIS)!;
    expect(b.actual.slice(0, 6)).toEqual([["2026-11-01", 24], ["2026-11-02", 23], ["2026-11-03", 22], ["2026-11-04", 21], ["2026-11-05", 20], ["2026-11-06", 18]]);
    expect(b.actual.slice(-2)).toEqual([["2026-11-16", 10], [DZIS, 10]]);
    const x = projekt({ start: "2026-11-01", due: "2026-12-01", tasks: [...zadania(1), ...["2026-10-01", "2026-11-01", DZIS].map((doneOn) => zadanie({ doneOn }))] });
    expect(burndown(x, DZIS)!.actual).toEqual([["2026-11-01", 2], [DZIS, 1]]);
    expect(b.forecastEnd).toBe("2026-11-28");
  });

  it("zakończony kończy się w dniu oddania, zaczynający się później jest pusty, bez dat nie ma wykresu", () => {
    expect(burndown(p("v2"), DZIS)!.actual.at(-1)).toEqual(["2026-11-13", 0]);
    expect(burndown(p("v2"), DZIS)!.forecastEnd).toBeNull();
    expect(burndown(p("ns"), DZIS)).toEqual({ actual: [], forecastEnd: null });
    expect([burndown(pusty, DZIS), burndown(projekt({ start: DZIS }), DZIS), burndown(projekt({ due: DZIS }), DZIS)]).toEqual([null, null, null]);
  });
});

describe("odczyt portfela", () => {
  it("liczby z makiety", () => {
    const r = portfolioReadout(projectsData());
    expect(karty(r)).toEqual([
      "W toku: 4 z 8 | 2 na czas | 1 planowane · 2 wstrz.",
      "Zagrożone: 1 | Projekt z baz danych — drony · prognoza 01.12 | termin 20.11 · +11 dni",
      "Najbliższy termin: 3 dni | Projekt z baz danych — drony · 20.11 | zostały 2 · zagrożony",
      "Zadania w tygodniu: 4 / 9 | 44% planu tygodnia | zostało 5 do niedzieli",
      "Czas w tygodniu: 4:00 / 16 h | 25% · zostało 12:00 | ",
      "Oddane w 2026: 1 | rhytm v2 · 13.11 | 2/2 zadań",
    ]);
    expect(wiersze(r[3])).toEqual(["rhytm v3: 1/3", "Projekt z baz danych — drony: 1/3", "Strona Fanaberia: 2/3", "Chainlock: 0/0"]);
    expect(wiersze(r[4])[0]).toBe("rhytm v3: 2:30/8:00");
    expect(r.map((x) => x.tone)).toEqual([null, "dn", null, null, null, null]);
  });

  it("od niedzieli tydzień kończy sobota; zapas poniżej 3 dni to nie opóźnienie", () => {
    expect(portfolioReadout(projectsData({ weekStart: "sun" }))[3].sub).toContain("do soboty");
    expect(portfolioReadout(zamien("dr", { due: "2026-12-03" }))[1].sub).toBe("termin 03.12 · zapas 2 dni");
  });

  it("puste konto i projekt bez dat nie dają NaN", () => {
    expect(karty(portfolioReadout(projectsData({ projects: [] })))).toEqual([
      "W toku: 0 z 0 | 0 na czas | 0 planowane · 0 wstrz.",
      "Zagrożone: 0 | wszystko na czas | ",
      "Najbliższy termin: — | brak terminów | ",
      "Zadania w tygodniu: 0 / 0 | 0% planu tygodnia | zostało 0 do niedzieli",
      "Czas w tygodniu: 0:00 / 0 h | 0% · zostało 0:00 | ",
      "Oddane w 2026: 0 | jeszcze żaden | ",
    ]);
    expect(JSON.stringify(portfolioReadout(projectsData({ projects: [pusty] })))).not.toMatch(/NaN|undefined|null dni/);
  });
});

describe("odczyt projektu", () => {
  const odczyt = (x: Project) => projectReadout(x, projectsData());

  it("rhytm v3 jak w makiecie", () => {
    const r = odczyt(p("v3"));
    expect(karty(r)).toEqual([
      "Postęp: 14 / 24 | 58% · 10 otwartych | Makiety 6/8",
      "Kondycja: Na czas | prognoza 28.11 | zapas 17 dni do 15.12",
      "Termin: 15.12 | za 28 dni | start 01.11 · dzień 17 z 45",
      "Tempo: 6,5 zad./tydz. | 13 zadań w 14 dni | potrzeba 2,5/tydz.",
      "Czas w tygodniu: 2:30 / 8 h | 31% · zostało 5:30 | tydz. 16–22.11",
      "Następny blok: 09:00 jutro | rhytm v3 · Projekty | 18.11, 09:00–11:00 · 2 h",
    ]);
    expect(wiersze(r[1])).toEqual(["Tempo: 6,5 zad./tydz.", "Zostało: 10", "Prognoza: 28.11", "Termin: 15.12", "Zapas: 17 dni"]);
    expect(wiersze(r[3])).toEqual(["Okres: 03.11–16.11 i dziś", "Zamknięte: 13", "Podzielone przez: 2 tyg."]);
    expect(wiersze(r[4])).toEqual(["Wykonane: 2:30", "Zaplanowane: 7:00", "Plan: 8:00"]);
    expect(wiersze(r[5])).toEqual(["Zadanie: Projekty", "Kolejne: pt. 20.11 09:00, sob. 21.11 14:00"]);
  });

  it("młody, zagrożony, gotowy i oddany", () => {
    expect(karty(odczyt(p("cl"))).slice(1, 4)).toEqual([
      "Kondycja: Za wcześnie | bez oceny | ocena od 21.11",
      "Termin: 10.01 | za 54 dni | start 14.11 · dzień 4 z 58",
      "Tempo: — | za wcześnie | potrzeba 0,6/tydz.",
    ]);
    expect(karty(odczyt(p("dr")))[1]).toBe("Kondycja: Zagrożony | prognoza 01.12 | spóźnienie 11 dni");
    const gotowy: Project = { ...p("v3"), tasks: zadania(2, { doneOn: "2026-11-16" }) };
    expect(karty(odczyt(gotowy))[1]).toBe("Kondycja: Gotowy | wszystko zrobione | można zakończyć");
    const oddany = karty(odczyt({ ...p("v3"), status: "done", finishedOn: DZIS }));
    expect(oddany.slice(0, 3)).toEqual([
      "Postęp: 14 / 24 | 58% · 10 pominiętych | Makiety 6/8",
      "Kondycja: Oddany | pominięto 10 zadań | oddany 17.11",
      "Termin: 15.12 | 28 dni przed czasem | start 01.11",
    ]);
  });

  it("bez dat, kamieni, zadań i bloków: kreski zamiast NaN", () => {
    for (const status of ["plan", "wip", "hold", "done"] as const) {
      const r = odczyt({ ...pusty, status });
      expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
      expect([r[0], r[2], r[3], r[5]].map((x) => x.v)).toEqual(["—", "—", "—", "—"]);
    }
    expect(karty(odczyt(pusty))[1]).toBe("Kondycja: — | bez oceny | bez terminu");
  });

  it("poniżej 7 dni ocenę obiecuje tylko „Za wcześnie”", () => {
    const tempo = (o: Partial<Project>) => odczyt({ ...p("cl"), ...o })[3];
    expect(wiersze(tempo({}))).toContain("Ocena od: 21.11");
    for (const o of [{ status: "hold" }, { status: "plan" }, { status: "done" }, { tasks: zadania(2, { doneOn: DZIS }) }] as Partial<Project>[]) {
      expect(tempo(o)).toMatchObject({ v: "—", d: "bez oceny", rows: [] });
    }
    expect(tempo({ due: "2026-11-16" })).toMatchObject({ v: "2,3", d: "1 zadanie w 3 dni" });
  });

  it("terminy względne i plan osiągnięty", () => {
    expect([DZIS, "2026-11-18", "2026-11-16"].map((due) => odczyt({ ...p("v3"), due })[2].d)).toEqual(["dziś", "jutro", "1 dzień po terminie"]);
    const pelny = { ...p("v3"), weeks: [{ from: "2026-11-16", done: 600 }] };
    expect(odczyt(pelny)[4]).toMatchObject({ d: "125% · plan osiągnięty", bar: 100 });
  });
});

describe("filtr obszarów", () => {
  const areas = ["A", "B", "C", "D", "E", "F", "pusty"].map((name) => ({ id: name, name }));
  const d = projectsData({ areas, projects: ["A", "B", "C", "D", "E", "F"].map((areaId) => projekt({ id: areaId, areaId })) });
  const nazwy = (selected: string | null) => {
    const { top, rest } = filterAreas(d, selected);
    return [top, rest].map((l) => l.map((a) => a.id).join(""));
  };

  it("od piątego pod „Więcej”, wybrany zawsze na wierzchu, pusty nigdzie", () => {
    expect(nazwy(null)).toEqual(["ABCD", "EF"]);
    expect(nazwy("F")).toEqual(["ABCF", "DE"]);
    expect(nazwy("B")).toEqual(["ABCD", "EF"]);
    expect(nazwy("pusty")).toEqual(["ABCD", "EF"]);
    expect(filterAreas(projectsData(), null)).toEqual({ top: OBSZARY.slice(0, 3), rest: [] });
  });
});
