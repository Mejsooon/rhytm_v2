import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc, revalidatePath, loadProjects, loadCalendar } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
  loadProjects: vi.fn(),
  loadCalendar: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from, rpc }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("./load-projects", () => ({ loadProjects }));
vi.mock("@/features/calendar/load-calendar", async (oryginal) => ({ ...(await oryginal<object>()), loadCalendar }));

import type { Project, ProjectsData } from "./model";
import { addProject, changeProject, deleteProjectForever, loadProjectBusy, planAttention, restoreProject, undoProject } from "./project-actions";
import type { ProjectInput } from "./project-change";
import { projekt, zadanie } from "./test-data";

const BLAD = "Nie udało się zapisać. Spróbuj ponownie.";
const ZMIENIONY = "Projekt zmienił się w innym oknie. Odśwież stronę.";
const ZLA_GODZINA = "Wpisz godzinę jako gg:mm. Blok musi skończyć się przed północą.";
const uuid = (n: number) => `c1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [P, OBSZAR, KAMIEN, BLOK, OBCY] = [1, 2, 3, 4, 5].map(uuid);

// Wtorek, 16:20
const DZIS = "2026-11-17";
const V = "2026-11-16T10:00:00.123456+00:00";
const V2 = "2026-11-17T15:20:00.654321+00:00";
const nowy: ProjectInput = {
  title: " Sieci ", areaId: OBSZAR, status: "plan", start: "2026-11-24", due: "2027-01-12", repo: "sieci-lab", description: " Opis ", planHours: 3, series: null,
  milestones: [{ id: null, name: " VLAN ", from: "2026-11-24", to: "2026-12-08" }],
};
const wynik = (o = {}) => ({
  id: P, created: false, saved_at: V2, before: { id: P }, milestones: null, tasks_before: [], tasks_after: {}, tasks_created: [], log_ids: [uuid(90)],
  blocks_before: [], blocks_created: [], habits_before: [], titles_before: {}, ...o,
});

let p: Project;
let tabele: Record<string, ReturnType<typeof fakeTable>>;
const ustaw = (o: Partial<Project> = {}) => (p = projekt({ id: P, areaId: OBSZAR, updatedAt: V, ...o }));
const zmiana = () => rpc.mock.calls.at(-1)![1].p_change;
// Wartości okna edycji takie, jak w zapisanym projekcie
const wartosci = (o: Partial<ProjectInput> = {}): ProjectInput => ({
  title: p.title, areaId: p.areaId, status: p.status, start: p.start, due: p.due, repo: p.repo, description: p.description, planHours: p.planHours,
  series: p.series && { days: p.series.days, startMin: p.series.startMin }, milestones: p.milestones, ...o,
});
const edytuj = (o: Partial<ProjectInput> = {}) => changeProject(P, { kind: "edit", values: wartosci(o) }, V);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${DZIS}T15:20:00Z`));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  ustaw();
  tabele = {
    profiles: fakeTable({ single: { timezone: "Europe/Warsaw", week_start: "mon" } }),
    project_areas: fakeTable({ single: { id: OBSZAR } }),
    projects: fakeTable({ count: 8, single: { id: P } }),
    project_blocks: fakeTable({ data: [] }),
  };
  from.mockImplementation((t: string) => tabele[t]);
  loadProjects.mockImplementation(
    async (_s: unknown, _u: string, id: string): Promise<ProjectsData> => ({
      today: DZIS, nowMin: 980, timezone: "Europe/Warsaw", clock: "24", weekStart: "mon", lastAreaId: null,
      areas: [{ id: OBSZAR, name: "Własne" }], projects: id === P ? [structuredClone(p)] : [],
    }),
  );
  rpc.mockImplementation(async (nazwa: string, a) =>
    nazwa === "save_project" ? { data: wynik(a.p_id === null ? { created: true, before: null } : {}), error: null } : { data: null, error: null },
  );
});
afterEach(() => vi.useRealTimers());

describe("nowy projekt", () => {
  it("bez sesji przekierowuje na /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(addProject(nowy)).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("zapisuje przycięte pola z kolejnym kolorem i odświeża ekrany", async () => {
    expect(await addProject(nowy)).toMatchObject({ ok: true, id: P, updatedAt: V2, undo: { created: true } });
    expect(rpc.mock.calls[0]).toMatchObject(["save_project", { p_id: null, p_expected: null }]);
    expect(zmiana()).toMatchObject({
      project: { title: "Sieci", description: "Opis", status: "plan", area_id: OBSZAR, color: 2 },
      milestones: [{ id: null, name: "VLAN", start_on: "2026-11-24", end_on: "2026-12-08", position: 0 }],
      blocks: [],
    });
    for (const a of ["/projekty", "/kalendarz", "/dzis", "/ustawienia/kosz"]) expect(revalidatePath).toHaveBeenCalledWith(a);
    expect(revalidatePath).toHaveBeenCalledWith("/projekty/[id]", "page");
  });

  it("w toku zakłada stały blok; bez miejsca przed terminem oddaje notice", async () => {
    const series = { days: [2, 4], startMin: 1140 };
    expect((await addProject({ ...nowy, status: "wip", start: DZIS, series })).notice).toBeUndefined();
    expect(zmiana().blocks).toMatchObject([{ op: "series", start_local: `${DZIS}T19:00`, duration_min: 90 }]);
    expect(await addProject({ ...nowy, status: "wip", start: DZIS, due: DZIS, milestones: [], series: { days: [1], startMin: 600 } })).toMatchObject({ ok: true, notice: "termin-minal" });
  });

  it("odrzucone wejścia nic nie zapisują i mają tekst z makiety", async () => {
    const kamien = (o = {}) => [{ id: null, name: "K", from: "2026-11-24", to: "2026-12-08", ...o }];
    const zle: [object, string?][] = [
      [{ title: " " }, "Podaj nazwę projektu."], [{ title: "x".repeat(121) }], [{ areaId: "x" }, "Wybierz obszar z listy."], [{ status: "x" }],
      [{ due: "2026-11-23" }, "Termin nie może być przed startem."], [{ start: null, milestones: [], due: "2026-11-16" }, "Termin nie może być w przeszłości (dziś 17.11.2026)."],
      [{ due: "2026-02-30" }], [{ planHours: 0 }], [{ planHours: 41 }], [{ planHours: NaN }], [{ description: "x".repeat(2001) }],
      [{ repo: "sieci lab" }, "Wpisz np. sieci-lab, Mejsooon/sieci-lab albo framer.com/strona — bez spacji."], [{ repo: "javascript:alert(1)" }],
      [{ milestones: kamien({ name: " " }) }, "Każdy kamień z datą potrzebuje nazwy."], [{ milestones: kamien({ name: "x".repeat(81) }) }],
      [{ milestones: kamien({ to: "2027-01-13" }) }, "Kamienie muszą mieścić się między startem a terminem."], [{ milestones: kamien({ from: "2026-11-23" }) }],
      [{ milestones: kamien({ from: "2026-12-09" }) }], [{ milestones: kamien({ id: KAMIEN }) }],
      [{ series: { days: [], startMin: 600 } }, "Wybierz przynajmniej jeden dzień."], [{ series: { days: [2, 2], startMin: 600 } }], [{ series: { days: [8], startMin: 600 } }],
      [{ series: { days: [2], startMin: 1261 } }, ZLA_GODZINA],
    ];
    for (const [z, tekst] of zle) {
      const w = await addProject({ ...nowy, ...z } as ProjectInput);
      expect([z, w.ok]).toEqual([z, false]);
      if (tekst) expect(w).toEqual({ ok: false, message: tekst });
    }
    tabele.project_areas = fakeTable({ single: null });
    expect(await addProject(nowy)).toEqual({ ok: false, message: "Wybierz obszar z listy." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("przyjmuje każdy kształt repo z podpowiedzi, puste daty i blok do północy", async () => {
    for (const repo of ["", "sieci-lab", "Mejsooon/sieci-lab", "framer.com/strona", "https://github.com/a/b?c=1"]) {
      expect([repo, (await addProject({ ...nowy, repo, start: null, due: null, milestones: [], series: { days: [2], startMin: 1260 } })).ok]).toEqual([repo, true]);
    }
  });
});

describe("zmiana projektu", () => {
  it("liczy ze świeżego odczytu i zapisuje z wersją z bazy", async () => {
    ustaw({ status: "plan" });
    expect(await changeProject(P, { kind: "status", to: "wip" }, V)).toMatchObject({ ok: true, updatedAt: V2, undo: { saved_at: V2 } });
    expect(loadProjects).toHaveBeenCalledWith(expect.anything(), "u1", P);
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_id: P, p_expected: V, p_change: { project: { status: "wip", resumed_on: DZIS }, log: ["stan → w toku"] } });
  });

  it("starsza wersja z ekranu i zmiana między odczytem a zapisem dają ten sam komunikat", async () => {
    expect(await changeProject(P, { kind: "status", to: "hold" }, "2026-11-15T10:00:00+00:00")).toEqual({ ok: false, message: ZMIENIONY });
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "project_changed" } });
    expect(await changeProject(P, { kind: "status", to: "hold" }, V)).toEqual({ ok: false, message: ZMIENIONY });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("ten sam stan to sukces bez zapisu", async () => {
    expect(await changeProject(P, { kind: "status", to: "wip" }, V)).toEqual({ ok: true, id: P, updatedAt: V });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("cudzy albo usunięty projekt, błąd odczytu i błąd bazy", async () => {
    for (const id of [OBCY, "x"]) expect(await changeProject(id, { kind: "delete" }, V)).toEqual({ ok: false, message: "Nie znaleziono projektu." });
    expect((await changeProject(P, { kind: "inne" } as never, V)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "x" } });
    expect(await changeProject(P, { kind: "delete" }, V)).toEqual({ ok: false, message: BLAD });
    loadProjects.mockRejectedValue(new Error("x"));
    expect(await changeProject(P, { kind: "delete" }, V)).toEqual({ ok: false, message: BLAD });
  });

  it("przepadające zadania: najpierw pytanie bez zapisu, po zgodzie zapis", async () => {
    ustaw({
      due: "2026-12-15",
      plan: { days: [2], startMin: 1140 },
      series: { blockId: BLOK, days: [2], startMin: 1140, durationMin: 180, until: "2026-12-15", ended: false, firstDay: "2026-11-03" },
      seriesDays: [{ blockId: BLOK, day: "2026-11-24", date: "2026-11-24", settled: false, foreign: 2 }],
    });
    const values = wartosci({ series: { days: [4], startMin: 1140 } });
    expect(await changeProject(P, { kind: "edit", values }, V)).toMatchObject({ ok: false, confirmLost: 2 });
    expect(rpc).not.toHaveBeenCalled();
    // Zgoda dotyczyła jednego zadania, a drugie doszło w międzyczasie
    expect(await changeProject(P, { kind: "edit", values }, V, 1)).toMatchObject({ ok: false, confirmLost: 2 });
    expect(rpc).not.toHaveBeenCalled();
    expect((await changeProject(P, { kind: "edit", values }, V, 2)).ok).toBe(true);
    expect(zmiana().blocks.map((b: { op: string }) => b.op)).toEqual(["end", "series"]);
  });

  it("odrzuca tylko to, co się zmieniło: przejęta nazwa, repo i miniony termin zostają", async () => {
    ustaw({ title: "x".repeat(150), repo: "stare repo ze spacją", due: "2026-11-01" });
    expect((await edytuj({ description: "nowy" })).ok).toBe(true);
    expect((await edytuj({ title: "y".repeat(121) })).ok).toBe(false);
    expect(await edytuj({ repo: "inne repo" })).toEqual({ ok: false, message: "Bez spacji, np. rhytm-v3." });
    expect((await edytuj({ due: "2026-11-02" })).ok).toBe(false);
    expect((await edytuj({ start: "2026-11-02" })).ok).toBe(false);
    expect(await edytuj({ areaId: OBCY })).toEqual({ ok: false, message: "Wybierz obszar z listy." });
    expect(rpc).toHaveBeenCalledOnce();
  });

  it("kamienie w edycji: teksty z makiety, także po terminie; z zadaniami nie do usunięcia", async () => {
    ustaw({
      start: "2026-11-01", due: "2026-12-01",
      milestones: [{ id: KAMIEN, name: "Makiety", from: "2026-11-01", to: "2026-12-24" }],
      tasks: [zadanie({ id: "a", milestoneId: KAMIEN }), zadanie({ id: "b", milestoneId: KAMIEN, doneOn: DZIS })],
    });
    expect((await edytuj({ description: "nowy" })).ok).toBe(true);
    const [k] = p.milestones;
    for (const [m, tekst] of [
      [{ ...k, name: "" }, "Kamień 1: wpisz nazwę."],
      [{ ...k, to: "2026-10-01" }, "Kamień 1: „do” jest przed „od”."],
      [{ ...k, from: "2026-10-31" }, "Kamień 1: zaczyna się przed startem projektu."],
    ] as const) expect(await edytuj({ milestones: [m] })).toEqual({ ok: false, message: tekst });
    expect(await edytuj({ milestones: [] })).toEqual({ ok: false, message: "Kamień „Makiety” ma 2 zadania. Przenieś je do innego kamienia, zanim go usuniesz." });
    // Kamień innego projektu
    expect((await edytuj({ milestones: [k, { ...k, id: OBCY }] })).ok).toBe(false);
    expect(rpc).toHaveBeenCalledOnce();
    ustaw({ ...p, tasks: [] });
    expect((await edytuj({ milestones: [] })).ok).toBe(true);
  });

  it("seria przesunięta w Kalendarzu na 23:00 nie blokuje zmiany opisu, zmieniona jest sprawdzana", async () => {
    const s = { days: [2], startMin: 1380 };
    ustaw({ plan: s, series: { ...s, blockId: BLOK, durationMin: 60, until: null, ended: false, firstDay: "2026-11-03" } });
    expect((await edytuj({ description: "nowy" })).ok).toBe(true);
    expect(zmiana().blocks).toEqual([]);
    expect(await edytuj({ series: { days: [3], startMin: 1380 } })).toEqual({ ok: false, message: ZLA_GODZINA });
    expect(await edytuj({ planHours: 8 })).toEqual({ ok: false, message: ZLA_GODZINA });
    expect((await edytuj({ series: { days: [], startMin: 600 } })).ok).toBe(false);
    // Wznowienie z taką pamięcią złamałoby regułę bazy
    ustaw({ status: "hold", plan: s });
    expect(await changeProject(P, { kind: "status", to: "wip" }, V)).toEqual({ ok: false, message: "Stały blok wyszedłby za północ. Zmień jego godzinę w „Edytuj”." });
    expect(rpc).toHaveBeenCalledOnce();
  });
});

describe("cofanie i kosz", () => {
  it("oddaje wynik zapisu bez utraty nieznanych pól", async () => {
    const undo = wynik({ nowe: 1 });
    expect(await undoProject(undo)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("undo_project", { p_undo: undo });
    expect(revalidatePath).toHaveBeenCalledWith("/projekty");
  });

  it("nowsze dane → komunikat; zły kształt nie dochodzi do bazy", async () => {
    for (const zle of [null, {}, wynik({ saved_at: "wczoraj" }), wynik({ created: true }), wynik({ blocks_before: [{}] })]) expect((await undoProject(zle)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "project_changed" } });
    expect(await undoProject(wynik())).toEqual({ ok: false, message: "Dane są nowsze, nie można cofnąć." });
  });

  it("przywrócenie i usunięcie na zawsze tylko z Kosza", async () => {
    expect(await restoreProject(P)).toEqual({ ok: true });
    expect(tabele.projects.update).toHaveBeenCalledWith({ deleted_at: null });
    // „W toku” wchodzi w ten stan od nowa, bez stałego bloku
    tabele.projects = fakeTable({ single: { id: P, status: "wip" } });
    expect(await restoreProject(P)).toEqual({ ok: true });
    expect(tabele.projects.update).toHaveBeenCalledWith({ deleted_at: null, resumed_on: DZIS, block_plan: null });
    expect(await deleteProjectForever(P)).toEqual({ ok: true });
    expect(tabele.projects.not.mock.calls).toEqual(Array(3).fill(["deleted_at", "is", null]));
    tabele.projects = fakeTable({ single: null });
    for (const akcja of [restoreProject, deleteProjectForever]) {
      expect(await akcja(P)).toEqual({ ok: false, message: "Nie znaleziono projektu." });
      expect((await akcja("x")).ok).toBe(false);
    }
  });
});

describe("„Wymaga uwagi”", () => {
  const terminy = [{ date: "2026-11-19", startMin: 1020 }, { date: "2026-11-18", startMin: 960 }];
  it("kolejne otwarte zadania bez bloku według terminu, po jednym na termin", async () => {
    const block = { blockId: BLOK, rowId: "w", date: "2026-11-20", startMin: 600, endMin: 720, own: true };
    ustaw({
      tasks: [
        zadanie({ id: "bez" }), zadanie({ id: "pozniej", title: "Później", due: "2026-12-01" }), zadanie({ id: "zBlokiem", due: "2026-11-18", block }),
        zadanie({ id: "zrobione", doneOn: DZIS, due: "2026-11-18" }), zadanie({ id: "pilne", title: "Pilne", due: "2026-11-19" }),
      ],
    });
    expect(await planAttention(P, terminy)).toMatchObject({ ok: true, undo: { id: P } });
    expect(rpc.mock.calls[0][1]).toEqual({
      p_id: P,
      p_expected: null,
      p_change: {
        blocks: [
          { op: "add", task_id: "pilne", start_local: "2026-11-18T16:00", duration_min: 120, timezone: "Europe/Warsaw" },
          { op: "add", task_id: "pozniej", start_local: "2026-11-19T17:00", duration_min: 120, timezone: "Europe/Warsaw" },
        ],
        log: ["blok: Pilne śr. 18.11 · 16:00–18:00", "blok: Później czw. 19.11 · 17:00–19:00"],
      },
    });
  });

  it("bez wolnych zadań, z terminem w przeszłości, poza „W toku” i w cudzym projekcie nic nie zapisuje", async () => {
    expect((await planAttention(P, terminy)).ok).toBe(false);
    ustaw({ tasks: [zadanie()] });
    for (const zle of [[], [{ date: DZIS, startMin: 960 }], [{ date: "2026-11-18", startMin: 1380 }], Array(15).fill(terminy[0])]) expect((await planAttention(P, zle)).ok).toBe(false);
    expect((await planAttention(OBCY, terminy)).ok).toBe(false);
    ustaw({ due: "2026-11-18", tasks: [zadanie()] });
    expect(await planAttention(P, terminy)).toEqual({ ok: false, message: "Termin projektu się zmienił. Odśwież stronę." });
    ustaw({ status: "hold", tasks: [zadanie()] });
    expect((await planAttention(P, terminy)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("zajęte terminy", () => {
  it("60 dni bloków i treningów, bez stałego bloku edytowanego projektu", async () => {
    const blok = (id: string, title: string) => ({ id, title, start_local: "2027-01-15T09:00:00", duration_min: 60, recurrence: null });
    loadCalendar.mockResolvedValue({
      blocks: [blok(BLOK, "Projekt"), blok(OBCY, "Praca")], exceptions: [],
      sport: [{ key: "s", title: "Push", date: "2026-11-18", startMin: 480, durationMin: 60, planned: true, skippedAt: null }],
    });
    tabele.project_blocks = fakeTable({ data: [{ block_id: BLOK }] });
    const w = await loadProjectBusy(P);
    expect(w.ok && w.busy.map((b) => [b.title, b.day])).toEqual([["Praca", "2027-01-15"], ["Push", "2026-11-18"]]);
    expect(loadCalendar.mock.calls[0][2]).toEqual({ from: "2026-11-16", to: "2027-01-15" });
    expect(tabele.project_blocks.eq).toHaveBeenCalledWith("origin", "series");
    const bez = await loadProjectBusy();
    expect(bez.ok && bez.busy).toHaveLength(3);
  });

  it("zły projekt i błędy odczytu", async () => {
    expect(await loadProjectBusy("x")).toEqual({ ok: false });
    loadCalendar.mockRejectedValue(new Error("x"));
    expect(await loadProjectBusy()).toEqual({ ok: false });
    tabele.profiles = fakeTable({ error: { message: "x" } });
    expect(await loadProjectBusy()).toEqual({ ok: false });
  });
});
