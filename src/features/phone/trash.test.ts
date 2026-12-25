import { beforeEach, expect, it, vi } from "vitest";

const { actions, log } = vi.hoisted(() => ({
  actions: { habit: { restore: vi.fn(), revert: vi.fn(), remove: vi.fn() }, point: { restore: vi.fn(), remove: vi.fn() } },
  log: { noteRestore: vi.fn(), forgetRestore: vi.fn() },
}));
vi.mock("@/features/settings/trash-kinds", () => ({ TRASH_ACTIONS: actions }));
vi.mock("@/features/settings/trash-actions", () => log);
vi.mock("@/features/pages/actions", () => ({ loadTrash: vi.fn() }));

import type { TrashData } from "@/features/pages/actions";
import { phoneTrashItems, restoreFromTrash, undoRestore } from "./trash";

const at = (day: number) => `2026-12-${String(day).padStart(2, "0")}T10:00:00Z`;
const EMPTY: TrashData = { pages: [], databases: [], rows: [], learn: [], projects: [], travel: [], food: [], habits: [], blocks: [], transactions: [] };

beforeEach(() => {
  vi.resetAllMocks();
  actions.habit.restore.mockResolvedValue({ ok: true });
  actions.habit.revert.mockResolvedValue({ ok: true });
  actions.point.restore.mockResolvedValue({ ok: true });
  log.noteRestore.mockResolvedValue({ id: "log" });
  log.forgetRestore.mockResolvedValue(undefined);
});

it("says in a few words what lies in the trash", () => {
  const block = { category: "Sport", inside: 1, durationMin: 60, start: "2026-11-14T18:00:00" };
  const items = phoneTrashItems(
    {
      ...EMPTY,
      projects: [{ kind: "task", id: "1", title: "Migracja", detail: "Zadanie · Projekt · rhytm v3", deletedAt: at(1) }],
      travel: [{ kind: "point", id: "2", title: "Oceanarium", detail: "Punkt planu · Podróż · Lizbona, dzień 2", deletedAt: at(2) }],
      rows: [{ id: "3", title: "Task Master", pageTitle: "Pluginy", children: 0, module: null, deletedAt: at(3) }],
      blocks: [
        { id: "4", title: "Basen", series: false, deletedAt: at(4), ...block },
        { id: "5", title: "", series: true, deletedAt: at(5), ...block },
      ],
      transactions: [
        { id: "6", title: "Kino", amount: -1038, category: "Rozrywka", deletedAt: at(6) },
        { id: "7", title: "Zwrot", amount: 20, category: "Inne", deletedAt: at(7) },
        { id: "8", title: "Na konto", amount: 100, category: "Przelew", deletedAt: at(8) },
      ],
    },
    { symbol: "zł", clock: "24" },
  );
  expect(items.map(({ title, detail }) => `${title}: ${detail}`)).toEqual([
    "Migracja: zadanie z projektu rhytm v3",
    "Oceanarium: punkt planu, Lizbona, dzień 2",
    "Task Master: wiersz, Pluginy",
    "Basen: blok, 14.11 o 18:00",
    "Blok: blok cykliczny o 18:00",
    "Kino: wydatek 1 038 zł, Rozrywka",
    "Zwrot: przychód 20 zł, Inne",
    "Na konto: przelew 100 zł",
  ]);
});

it("notes a restore and takes the note back with the undo", async () => {
  expect(await restoreFromTrash("habit", "h", "Medytacja")).toEqual({ ok: true, canUndo: true, logId: "log" });
  expect(await undoRestore("habit", "h", "log")).toEqual({ ok: true });
  expect(actions.habit.revert).toHaveBeenCalledWith("h");
  expect(log.forgetRestore).toHaveBeenCalledWith("log");
  expect(await restoreFromTrash("point", "p", "Oceanarium")).toMatchObject({ canUndo: false });
  expect((await undoRestore("point", "p", null)).ok).toBe(false);
});

it("a refused restore keeps its reason and is not noted", async () => {
  actions.habit.restore.mockResolvedValue({ ok: false, message: "Limit", limit: "habits" });
  expect(await restoreFromTrash("habit", "h", "Medytacja")).toEqual({ ok: false, message: "Limit" });
  expect(log.noteRestore).not.toHaveBeenCalled();
  log.noteRestore.mockRejectedValue(new Error("timeout"));
  actions.habit.restore.mockResolvedValue({ ok: true });
  expect(await restoreFromTrash("habit", "h", "Medytacja")).toMatchObject({ ok: true, logId: null });
});
