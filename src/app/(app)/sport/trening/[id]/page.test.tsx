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

import TreningPage from "./page";

// Strona opakowuje dane w Suspense; wywołujemy wewnętrzny komponent serwerowy wprost
async function wyrenderujWewnetrzny(id: string, adres: { data?: string; godzina?: string } = {}) {
  const suspense = TreningPage({
    params: Promise.resolve({ id }),
    searchParams: Promise.resolve(adres),
  }) as ReactElement<{ children: ReactElement }>;
  const wewnetrzny = suspense.props.children as ReactElement<
    Record<string, unknown>
  > & {
    type: (p: Record<string, unknown>) => Promise<unknown>;
  };
  return wewnetrzny.type(wewnetrzny.props);
}

beforeEach(() => vi.clearAllMocks());

describe("/sport/trening/[id]", () => {
  it("brak albo cudzy trening → notFound()", async () => {
    loadWorkout.mockResolvedValue(null);
    await expect(
      wyrenderujWewnetrzny("00000000-0000-4000-8000-000000000000"),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
    expect(loadWorkout).toHaveBeenCalledWith(
      expect.anything(),
      "u1",
      "00000000-0000-4000-8000-000000000000",
    );
  });

  it("istniejący trening renderuje GymLog", async () => {
    loadWorkout.mockResolvedValue({ sets: [] });
    await expect(wyrenderujWewnetrzny("x")).resolves.toBeTruthy();
    expect(notFound).not.toHaveBeenCalled();
  });

  it("?data&godzina trafia do wpisu tylko w całości i poprawne", async () => {
    loadWorkout.mockResolvedValue({ sets: [] });
    const initial = async (adres: { data?: string; godzina?: string }) =>
      ((await wyrenderujWewnetrzny("x", adres)) as ReactElement<{ initial: unknown }>).props.initial;
    expect(await initial({ data: "2026-11-17", godzina: "09:00" })).toEqual({ date: "2026-11-17", start: "09:00" });
    for (const zly of [{}, { data: "2026-11-17" }, { data: "2026-11-17", godzina: "25:00" }, { data: "17.11.2026", godzina: "09:00" }])
      expect(await initial(zly)).toBeNull();
  });
});
