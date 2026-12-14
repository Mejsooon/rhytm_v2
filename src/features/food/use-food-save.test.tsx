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

it("powtórzone kliknięcie przepada, a zjedz – cofnij – zjedz zapisuje się po kolei", async () => {
  const dane = foodData();
  const id = dane.entries.find((e) => e.date === dane.today && e.recipeId === "kur")!.id;
  const zwolnij: (() => void)[] = [];
  changeEntries.mockImplementation(() => new Promise((ok) => zwolnij.push(() => ok({ ok: true, undo: { upsert: [], remove: [] } }))));
  const { result } = renderHook(() => useFoodSave(dane));
  const stan = (status: "eaten" | "plan"): EntryOp[] => [{ op: "status", id, status }];

  await act(async () => {
    void result.current.save(stan("eaten"), "a");
    void result.current.save(stan("eaten"), "a");
    void result.current.save(stan("plan"), "b");
    void result.current.save(stan("eaten"), "c");
  });
  for (let i = 0; i < 3; i++) await act(async () => zwolnij[i]());
  expect(changeEntries.mock.calls.map(([o]) => o[0].status)).toEqual(["eaten", "plan", "eaten"]);
});
