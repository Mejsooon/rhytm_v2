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

import TripPage from "./page";

// The page wraps its data in Suspense; call the inner server component directly
function renderPage(id: string) {
  const { children } = (TripPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) }) as ReactElement<{ children: ReactElement }>).props;
  return (children.type as (p: unknown) => Promise<unknown>)(children.props);
}

it("a missing or deleted trip is a 404, an existing one opens", async () => {
  loadTrip.mockResolvedValueOnce(null);
  await expect(renderPage("brak")).rejects.toThrow("NEXT_NOT_FOUND");
  loadTrip.mockResolvedValueOnce({});
  await expect(renderPage("p1")).resolves.toBeTruthy();
  expect(loadTrip).toHaveBeenLastCalledWith(expect.anything(), "u1", "p1");
});
