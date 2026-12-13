import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, rpc, revalidatePath, loadProjects } = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
  loadProjects: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from, rpc }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("./load-projects", () => ({ loadProjects }));

import type { Project, ProjectsData, Task, TaskBlock, TaskStatus } from "./model";
import { addTask, deleteTask, deleteTaskForever, restoreTask, saveTask, setTaskStatus, type TaskInput } from "./task-actions";
import { projekt, zadanie } from "./test-data";

const uuid = (n: number) => `c1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [P, Z, KAMIEN, BLOK, WIERSZ, OBCY] = [1, 2, 3, 4, 5, 6].map(uuid);
// Wtorek, 16:20
const DZIS = "2026-11-17";
const V = "2026-11-16T10:00:00.123456+00:00";
const V2 = "2026-11-17T15:20:00.654321+00:00";
const nowe: TaskInput = { title: " Projekty ", milestoneId: KAMIEN, status: "todo", priority: "hi", due: "2026-12-30", note: "", block: null };
const TERMIN = { date: "2026-11-19", startMin: 1080, endMin: 1200 };
const PRZESUNIETY = { date: "2026-11-20", startMin: 600, endMin: 660 };
const blok = (own: boolean): TaskBlock => ({ blockId: BLOK, rowId: WIERSZ, ...TERMIN, own });

let p: Project;
let tabele: Record<string, ReturnType<typeof fakeTable>>;
const ustaw = (t: Partial<Task> = {}, inne: Task[] = []) =>
  (p = projekt({
    id: P, start: "2026-11-01", due: "2026-12-15",
    milestones: [{ id: KAMIEN, name: "Makiety", from: "2026-11-01", to: "2026-11-24" }],
    tasks: [zadanie({ id: Z, title: "Projekty", milestoneId: KAMIEN, priority: "hi", updatedAt: V, ...t }), ...inne],
  }));
const wejscie = (o: Partial<TaskInput> = {}): TaskInput => {
  const { title, milestoneId, status, priority, due, note, block } = p.tasks[0];
  return { title, milestoneId, status, priority, due, note, block: block && { date: block.date, startMin: block.startMin, endMin: block.endMin }, ...o };
};
const zapisz = (o: Partial<TaskInput> = {}) => saveTask(Z, wejscie(o), { updatedAt: V, block: wejscie().block });
const zmiana = () => rpc.mock.calls.at(-1)![1].p_change;

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  ustaw();
  tabele = { project_tasks: fakeTable({ single: { id: Z, project_id: P } }), tasks: fakeTable({ count: 0 }) };
  from.mockImplementation((t: string) => tabele[t]);
  loadProjects.mockImplementation(
    async (_s: unknown, _u: string, id: string): Promise<ProjectsData> => ({
      today: DZIS, nowMin: 980, timezone: "Europe/Warsaw", clock: "24", weekStart: "mon", lastAreaId: null, areas: [], projects: id === P ? [structuredClone(p)] : [],
    }),
  );
  rpc.mockImplementation(async (_n: string, { p_change: ch }) => ({
    data: { id: P, saved_at: V, tasks_after: Object.fromEntries([...(ch.tasks ?? []).map((t: { id: string }) => t.id), ...(ch.delete_tasks ?? [])].map((id) => [id, V2])) },
    error: null,
  }));
});

describe("nowe zadanie", () => {
  it("bez sesji przekierowuje na /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(addTask(P, nowe)).rejects.toThrow("REDIRECT:/logowanie");
  });

  it("z blokiem: jedno id w zadaniu i bloku, dziennik i odświeżenie", async () => {
    const w = await addTask(P, { ...nowe, block: TERMIN });
    expect(w).toMatchObject({ ok: true, updatedAt: V2, undo: { id: P } });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("save_project", {
      p_id: P,
      p_expected: null,
      p_change: {
        tasks: [{ id: w.id, title: "Projekty", milestone_id: KAMIEN, status: "todo", priority: "hi", due_on: "2026-12-30", note: "" }],
        blocks: [{ op: "add", task_id: w.id, start_local: "2026-11-19T18:00", duration_min: 120, timezone: "Europe/Warsaw" }],
        log: ["dodano: Projekty", "blok: Projekty czw. 19.11 · 18:00–20:00"],
      },
    });
    for (const a of ["/projekty", "/kalendarz", "/dzis", "/ustawienia/kosz"]) expect(revalidatePath).toHaveBeenCalledWith(a);
  });

  it("odrzucone wejścia nic nie zapisują", async () => {
    const zle: [object, string?][] = [
      [{ title: " " }, "Wpisz nazwę zadania."], [{ title: "x".repeat(201) }], [{ status: "x" }], [{ priority: "x" }], [{ note: "x".repeat(5001) }],
      // Kamień innego projektu: baza pilnuje tylko właściciela
      [{ milestoneId: OBCY }, "Nie znaleziono kamienia. Odśwież stronę."],
      [{ due: "2026-10-31" }, "Termin zadania nie może być przed startem projektu (01.11.2026)."], [{ due: "2026-02-30" }],
      [{ block: { date: DZIS, startMin: 980, endMin: 1040 } }, "Blok w przeszłości: teraz jest 17.11, 16:20."], [{ block: { date: "2026-11-16", startMin: 1200, endMin: 1260 } }],
      [{ block: { ...TERMIN, endMin: 1080 } }, "Podaj godziny gg:mm, koniec po początku."], [{ block: { ...TERMIN, endMin: 1094 } }, "Blok musi trwać co najmniej 15 minut."],
      [{ block: { ...TERMIN, endMin: 1441 } }],
    ];
    for (const [z, tekst] of zle) {
      const w = await addTask(P, { ...nowe, ...z } as TaskInput);
      expect([z, w.ok]).toEqual([z, false]);
      if (tekst) expect(w).toEqual({ ok: false, message: tekst });
    }
    for (const id of [OBCY, "x"]) expect(await addTask(id, nowe)).toEqual({ ok: false, message: "Nie znaleziono projektu." });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("zapis zadania i jego blok", () => {
  it("bez bloku: pola bez operacji na Kalendarzu i bez wpisu; bez zmian nic nie zapisuje", async () => {
    expect(await zapisz({ note: "x" })).toMatchObject({ ok: true, id: Z, updatedAt: V2 });
    // Tylko zmienione pole: odhaczenie z Dziś w trakcie zapisu zostaje
    expect(zmiana()).toEqual({ tasks: [{ id: Z, note: "x" }], blocks: [], log: [] });
    expect(await zapisz()).toEqual({ ok: true, id: Z, updatedAt: V });
    expect(rpc).toHaveBeenCalledOnce();
  });

  it("własny blok przesuwa albo usuwa, niezmieniony zostawia", async () => {
    ustaw({ block: blok(true) });
    await zapisz({ note: "x" });
    expect(zmiana().blocks).toEqual([]);
    await zapisz({ block: PRZESUNIETY });
    expect(zmiana()).toMatchObject({
      blocks: [{ op: "move", block: BLOK, start_local: "2026-11-20T10:00", duration_min: 60 }],
      log: ["blok: Projekty pt. 20.11 · 10:00–11:00"],
    });
    await zapisz({ block: null });
    expect(zmiana()).toMatchObject({ blocks: [{ op: "delete", block: BLOK }], log: ["zdjęto blok: Projekty"] });
  });

  it("cudzy blok traci tylko zadanie, nowy termin zakłada nowy blok", async () => {
    ustaw({ block: blok(false) });
    await zapisz({ block: null });
    expect(zmiana().blocks).toEqual([{ op: "detach", task_row: WIERSZ }]);
    await zapisz({ block: PRZESUNIETY });
    expect(zmiana().blocks).toMatchObject([{ op: "detach", task_row: WIERSZ }, { op: "add", task_id: Z, start_local: "2026-11-20T10:00" }]);
    await deleteTask(Z);
    expect(zmiana().blocks).toEqual([{ op: "detach", task_row: WIERSZ }]);
  });

  it("własny blok z dawnym zadaniem, którego loader nie widzi, jest traktowany jak cudzy", async () => {
    ustaw({ block: blok(true) });
    tabele.tasks = fakeTable({ count: 1 });
    await zapisz({ block: PRZESUNIETY });
    expect(zmiana().blocks.map((b: { op: string }) => b.op)).toEqual(["detach", "add"]);
    await zapisz({ block: null });
    expect(zmiana().blocks).toEqual([{ op: "detach", task_row: WIERSZ }]);
    await deleteTask(Z);
    expect(zmiana().blocks).toEqual([{ op: "detach", task_row: WIERSZ }]);
    expect(tabele.tasks.eq).toHaveBeenCalledWith("block_id", BLOK);
    expect(tabele.tasks.neq).toHaveBeenCalledWith("id", WIERSZ);
    tabele.tasks = fakeTable({ error: { message: "x" } });
    expect((await zapisz({ block: null })).ok).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("stare okno nie rusza bloku zmienionego gdzie indziej", async () => {
    const stary = { updatedAt: V, block: null };
    // Blok dodany w innej karcie, przesunięty w Kalendarzu i taki, który już się zaczął
    ustaw({ block: blok(true) });
    const zaczety = { date: DZIS, startMin: 960, endMin: 1080 };
    for (const block of [null, PRZESUNIETY, zaczety]) {
      expect((await saveTask(Z, wejscie({ note: "x", block }), { updatedAt: V, block })).ok).toBe(true);
      expect(zmiana()).toEqual({ tasks: [{ id: Z, note: "x" }], blocks: [], log: [] });
    }
    for (const [i, seen] of [[PRZESUNIETY, null], [null, PRZESUNIETY]] as const) {
      expect(await saveTask(Z, wejscie({ note: "x", block: i }), { updatedAt: V, block: seen })).toEqual({ ok: false, message: "Blok zmienił się w Kalendarzu. Odśwież stronę." });
    }
    expect((await saveTask(Z, wejscie(), { ...stary, block: { ...TERMIN, endMin: 1 } })).ok).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("starsza wersja, cudze zadanie i zadanie spoza projektu nie zapisują", async () => {
    expect(await saveTask(Z, wejscie({ note: "x" }), { updatedAt: "2026-11-15T10:00:00+00:00", block: null })).toEqual({ ok: false, message: "Zadanie zmieniło się w innym oknie. Odśwież stronę." });
    tabele.project_tasks = fakeTable({ single: null });
    for (const id of [OBCY, "x"]) {
      expect(await saveTask(id, wejscie(), { updatedAt: V, block: null })).toEqual({ ok: false, message: "Nie znaleziono zadania." });
      expect((await setTaskStatus(id, "done")).ok).toBe(false);
      expect((await deleteTask(id)).ok).toBe(false);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("termin sprzed przesuniętego startu zostaje, zmieniony jest sprawdzany", async () => {
    ustaw({ due: "2026-10-20" });
    expect((await zapisz({ note: "x" })).ok).toBe(true);
    expect((await zapisz({ due: "2026-10-21" })).ok).toBe(false);
  });

  it("blok usunięty w międzyczasie w Kalendarzu", async () => {
    ustaw({ block: blok(true) });
    rpc.mockResolvedValue({ data: null, error: { code: "P0002", message: "block_not_found" } });
    expect(await zapisz({ block: PRZESUNIETY })).toEqual({ ok: false, message: "Blok zmienił się w Kalendarzu. Odśwież stronę." });
  });
});

describe("status", () => {
  const log = async (to: TaskStatus) => (await setTaskStatus(Z, to), zmiana().log);

  it("liczy od stanu w bazie: ten sam status to sukces bez zapisu", async () => {
    rpc.mockImplementation(async (_n: string, { p_change: ch }) => {
      p.tasks[0].status = ch.tasks[0].status;
      return { data: { tasks_after: { [Z]: V2 } }, error: null };
    });
    expect(await setTaskStatus(Z, "done")).toMatchObject({ ok: true, id: Z, updatedAt: V2 });
    expect(zmiana()).toEqual({ tasks: [{ id: Z, status: "done" }], log: ["zrobione: Projekty", "kamień zrobiony: Makiety"] });
    expect(await setTaskStatus(Z, "done")).toEqual({ ok: true, id: Z, updatedAt: V });
    expect((await setTaskStatus(Z, "todo")).ok).toBe(true);
    expect([rpc.mock.calls.length, p.tasks[0].status]).toEqual([2, "todo"]);
    expect((await setTaskStatus(Z, "x" as TaskStatus)).ok).toBe(false);
  });

  it("kamień zrobiony dopiero po ostatnim zadaniu", async () => {
    ustaw({}, [zadanie({ id: OBCY, milestoneId: KAMIEN })]);
    expect(await log("done")).toEqual(["zrobione: Projekty"]);
    ustaw({ milestoneId: null });
    expect(await log("done")).toEqual(["zrobione: Projekty"]);
    expect(await log("doing")).toEqual(["w toku: Projekty"]);
  });

  it("zmiana statusu w oknie razem z blokiem zapisuje oba zdarzenia", async () => {
    await zapisz({ status: "done", block: TERMIN });
    expect(zmiana().log).toEqual(["zrobione: Projekty", "kamień zrobiony: Makiety", "blok: Projekty czw. 19.11 · 18:00–20:00"]);
  });
});

describe("usunięcie i kosz", () => {
  it("usuwa miękko razem z własnym przyszłym blokiem", async () => {
    ustaw({ block: blok(true) });
    expect(await deleteTask(Z)).toMatchObject({ ok: true, id: Z, undo: { id: P } });
    expect(zmiana()).toEqual({ delete_tasks: [Z], blocks: [{ op: "delete", block: BLOK }], log: ["usunięto: Projekty"] });
    ustaw();
    await deleteTask(Z);
    expect(zmiana().blocks).toEqual([]);
    ustaw({ block: blok(true), future: [blok(true), { ...blok(false), blockId: OBCY, rowId: KAMIEN }] });
    await deleteTask(Z);
    expect(zmiana().blocks).toEqual([{ op: "delete", block: BLOK }, { op: "detach", task_row: KAMIEN }]);
  });

  it("przywrócenie i usunięcie na zawsze tylko z Kosza", async () => {
    expect(await restoreTask(Z)).toEqual({ ok: true });
    expect(tabele.project_tasks.update).toHaveBeenCalledWith({ deleted_at: null });
    expect(await deleteTaskForever(Z)).toEqual({ ok: true });
    expect(tabele.project_tasks.not.mock.calls).toEqual([["deleted_at", "is", null], ["deleted_at", "is", null]]);
    tabele.project_tasks = fakeTable({ single: null });
    for (const akcja of [restoreTask, deleteTaskForever]) expect(await akcja(Z)).toEqual({ ok: false, message: "Nie znaleziono zadania." });
  });
});
