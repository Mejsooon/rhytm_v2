import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { loadSport } = vi.hoisted(() => ({ loadSport: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
  }),
}));
vi.mock("@/features/sport/load-sport", () => ({ loadSport }));
vi.mock("@/features/sport/sport-view", () => ({ SportView: () => null }));

import SportPage from "./page";

type Query = Record<string, string>;

// The page wraps its data in Suspense; call the inner server component directly
async function viewProps(query: Query) {
  const suspense = SportPage({
    searchParams: Promise.resolve(query),
  }) as ReactElement<{ children: ReactElement }>;
  const inner = suspense.props.children as ReactElement<
    Record<string, unknown>
  > & { type: (p: Record<string, unknown>) => Promise<ReactElement> };
  const view = await inner.type(inner.props);
  return view.props as Record<string, unknown>;
}

beforeEach(() => {
  vi.clearAllMocks();
  loadSport.mockResolvedValue({
    month: "2026-11",
    today: "2026-11-17",
    items: [],
  });
});

describe("/sport", () => {
  it("month and selected item from the address", async () => {
    const p = await viewProps({ miesiac: "2026-10", wybrany: "s:abc" });
    expect(loadSport).toHaveBeenCalledWith(
      expect.anything(),
      "u1",
      "2026-10",
    );
    expect(p.selectedKey).toBe("s:abc");
    expect(p.newGym).toBeNull();
  });

  it("`?nowy=silownia&data&godzina` → an empty workout at that time", async () => {
    const p = await viewProps({
      nowy: "silownia",
      data: "2026-11-20",
      godzina: "18:30",
    });
    expect(p.newGym).toEqual({ date: "2026-11-20", start: "18:30" });
  });

  it("`?nowy=silownia` without a valid date and time → null (the view takes today and now)", async () => {
    const p = await viewProps({
      nowy: "silownia",
      data: "x",
      godzina: "25:00",
    });
    expect(p.newGym).toEqual({ date: null, start: null });
  });

  it("`?nowy=bieg` without `miesiac` takes the month from the date", async () => {
    const p = await viewProps({
      nowy: "bieg",
      data: "2026-12-03",
      godzina: "06:45",
    });
    expect(loadSport).toHaveBeenCalledWith(
      expect.anything(),
      "u1",
      "2026-12",
    );
    expect(p.newRun).toEqual({ date: "2026-12-03", start: "06:45" });
  });

  it("`?nowy=bieg` with an invalid time → null, and an explicit `miesiac` wins", async () => {
    const p = await viewProps({
      nowy: "bieg",
      miesiac: "2026-10",
      data: "2026-12-03",
      godzina: "99:00",
    });
    expect(loadSport).toHaveBeenCalledWith(
      expect.anything(),
      "u1",
      "2026-10",
    );
    expect(p.newRun).toEqual({ date: "2026-12-03", start: null });
  });

  it("`?bieg=` and `?usun=` reach the view", async () => {
    const p = await viewProps({ miesiac: "2026-11", bieg: "abc", nowy: "bieg", usun: "s:xyz" });
    expect(p.runId).toBe("abc");
    expect(p.newRun).toBeNull();
    expect(p.deleteKey).toBe("s:xyz");
  });

  it("`?plan=` from the template editor gives back the time and the template, and skips invalid values", async () => {
    const p = await viewProps({ plan: "2026-11-20", od: "18:00", do: "25:00", szablon: "t1", trening: "s:a" });
    expect(p.planBack).toEqual({ date: "2026-11-20", start: "18:00", end: undefined, templateId: "t1", itemKey: "s:a", run: undefined });
    expect((await viewProps({ plan: "jutro" })).planBack).toBeNull();
  });

  it("`?plan=` with a run kind carries the run from the Today screen, and skips an invalid kind and distance", async () => {
    expect((await viewProps({ plan: "2026-11-20", rodzaj: "long", km: "12,5" })).planBack).toMatchObject({ run: { runKind: "long", distanceText: "12,5" } });
    expect((await viewProps({ plan: "2026-11-20", rodzaj: "long", km: "500" })).planBack).toMatchObject({ run: { runKind: "long", distanceText: undefined } });
    expect((await viewProps({ plan: "2026-11-20", rodzaj: "toString" })).planBack).toMatchObject({ run: undefined });
  });
});
