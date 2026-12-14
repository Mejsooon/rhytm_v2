import type { ReactElement } from "react";
import { expect, it, vi } from "vitest";

const { notFound, loadTrip } = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  loadTrip: vi.fn(),
}));
vi.mock("next/navigation", () => ({ notFound, redirect: vi.fn() }));
vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }) }));
vi.mock("@/features/travel/load-travel", () => ({ loadTrip }));
vi.mock("@/features/travel/trip-view", () => ({ TripView: () => null }));

import WyjazdPage from "./page";

// Strona opakowuje dane w Suspense; wywołujemy wewnętrzny komponent serwerowy wprost
function strona(id: string) {
  const { children } = (WyjazdPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) }) as ReactElement<{ children: ReactElement }>).props;
  return (children.type as (p: unknown) => Promise<unknown>)(children.props);
}

it("nieistniejący albo usunięty wyjazd to 404, istniejący się otwiera", async () => {
  loadTrip.mockResolvedValueOnce(null);
  await expect(strona("brak")).rejects.toThrow("NEXT_NOT_FOUND");
  loadTrip.mockResolvedValueOnce({});
  await expect(strona("p1")).resolves.toBeTruthy();
  expect(loadTrip).toHaveBeenLastCalledWith(expect.anything(), "u1", "p1");
});
