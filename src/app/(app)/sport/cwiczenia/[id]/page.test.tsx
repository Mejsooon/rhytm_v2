import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { notFound, loadExercise } = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  loadExercise: vi.fn(),
}));
vi.mock("next/navigation", () => ({ notFound, redirect: vi.fn() }));
vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
  }),
}));
vi.mock("@/features/sport/load-sport", () => ({ loadExercise }));
vi.mock("@/features/sport/exercise-detail", () => ({
  ExerciseDetail: () => null,
}));

import ExercisePage from "./page";

// The page wraps its data in Suspense; call the inner server component directly
async function renderInner(id: string) {
  const suspense = ExercisePage({
    params: Promise.resolve({ id }),
  }) as ReactElement<{ children: ReactElement }>;
  const inner = suspense.props.children as ReactElement<
    Record<string, unknown>
  > & {
    type: (p: Record<string, unknown>) => Promise<unknown>;
  };
  return inner.type(inner.props);
}

beforeEach(() => vi.clearAllMocks());

describe("/sport/cwiczenia/[id]", () => {
  it("missing or someone else's exercise → notFound()", async () => {
    loadExercise.mockResolvedValue(null);
    await expect(
      renderInner("00000000-0000-4000-8000-000000000000"),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
    expect(loadExercise).toHaveBeenCalledWith(
      expect.anything(),
      "u1",
      "00000000-0000-4000-8000-000000000000",
    );
  });

  it("an existing exercise renders ExerciseDetail", async () => {
    loadExercise.mockResolvedValue({ history: [] });
    await expect(renderInner("x")).resolves.toBeTruthy();
    expect(notFound).not.toHaveBeenCalled();
  });
});
