import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const { changeEntries, undoEntries, toast } = vi.hoisted(() => ({ changeEntries: vi.fn(), undoEntries: vi.fn(), toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./entry-actions", () => ({ changeEntries, undoEntries, setShopping: vi.fn(), undoShopping: vi.fn() }));

import type { EntryOp } from "./model";
import { foodData } from "./test-data";
import { useFoodSave } from "./use-food-save";

beforeEach(() => vi.resetAllMocks());

it("a repeated click is dropped, and eat – undo – eat saves in order", async () => {
  const data = foodData();
  const id = data.entries.find((e) => e.date === data.today && e.recipeId === "kur")!.id;
  const releases: (() => void)[] = [];
  changeEntries.mockImplementation(() => new Promise((ok) => releases.push(() => ok({ ok: true, undo: { upsert: [], remove: [] } }))));
  const { result } = renderHook(() => useFoodSave(data));
  const state = (status: "eaten" | "plan"): EntryOp[] => [{ op: "status", id, status }];

  await act(async () => {
    void result.current.save(state("eaten"), "a");
    void result.current.save(state("eaten"), "a");
    void result.current.save(state("plan"), "b");
    void result.current.save(state("eaten"), "c");
  });
  for (let i = 0; i < 3; i++) await act(async () => releases[i]());
  expect(changeEntries.mock.calls.map(([o]) => o[0].status)).toEqual(["eaten", "plan", "eaten"]);
});
