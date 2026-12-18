import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { notFound, loadWorkout } = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  loadWorkout: vi.fn(),
}));
vi.mock("next/navigation", () => ({ notFound, redirect: vi.fn() }));
vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
  }),
}));
vi.mock("@/features/sport/load-sport", () => ({ loadWorkout }));
vi.mock("@/features/sport/gym-log", () => ({ GymLog: () => null }));

import WorkoutPage from "./page";

// The page wraps its data in Suspense; call the inner server component directly
async function renderInner(id: string, query: { data?: string; godzina?: string } = {}) {
  const suspense = WorkoutPage({
    params: Promise.resolve({ id }),
    searchParams: Promise.resolve(query),
  }) as ReactElement<{ children: ReactElement }>;
  const inner = suspense.props.children as ReactElement<
    Record<string, unknown>
  > & {
    type: (p: Record<string, unknown>) => Promise<unknown>;
  };
  return inner.type(inner.props);
}

beforeEach(() => vi.clearAllMocks());

describe("/sport/trening/[id]", () => {
  it("missing or someone else's workout → notFound()", async () => {
    loadWorkout.mockResolvedValue(null);
    await expect(
      renderInner("00000000-0000-4000-8000-000000000000"),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
    expect(loadWorkout).toHaveBeenCalledWith(
      expect.anything(),
      "u1",
      "00000000-0000-4000-8000-000000000000",
    );
  });

  it("an existing workout renders GymLog", async () => {
    loadWorkout.mockResolvedValue({ sets: [] });
    await expect(renderInner("x")).resolves.toBeTruthy();
    expect(notFound).not.toHaveBeenCalled();
  });

  it("`?data&godzina` reaches the entry only when complete and valid", async () => {
    loadWorkout.mockResolvedValue({ sets: [] });
    const initial = async (query: { data?: string; godzina?: string }) =>
      ((await renderInner("x", query)) as ReactElement<{ initial: unknown }>).props.initial;
    expect(await initial({ data: "2026-11-17", godzina: "09:00" })).toEqual({ date: "2026-11-17", start: "09:00" });
    for (const invalid of [{}, { data: "2026-11-17" }, { data: "2026-11-17", godzina: "25:00" }, { data: "17.11.2026", godzina: "09:00" }])
      expect(await initial(invalid)).toBeNull();
  });
});
