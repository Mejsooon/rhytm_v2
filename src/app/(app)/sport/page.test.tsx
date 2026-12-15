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

type Parametry = Record<string, string>;

// Strona opakowuje dane w Suspense; wywołujemy wewnętrzny komponent serwerowy wprost
async function propsWidoku(parametry: Parametry) {
  const suspense = SportPage({
    searchParams: Promise.resolve(parametry),
  }) as ReactElement<{ children: ReactElement }>;
  const wewnetrzny = suspense.props.children as ReactElement<
    Record<string, unknown>
  > & { type: (p: Record<string, unknown>) => Promise<ReactElement> };
  const widok = await wewnetrzny.type(wewnetrzny.props);
  return widok.props as Record<string, unknown>;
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
  it("miesiąc i wybrany z adresu", async () => {
    const p = await propsWidoku({ miesiac: "2026-10", wybrany: "s:abc" });
    expect(loadSport).toHaveBeenCalledWith(
      expect.anything(),
      "u1",
      "2026-10",
    );
    expect(p.selectedKey).toBe("s:abc");
    expect(p.newGym).toBeNull();
  });

  it("?nowy=silownia&data&godzina → pusty trening na ten termin", async () => {
    const p = await propsWidoku({
      nowy: "silownia",
      data: "2026-11-20",
      godzina: "18:30",
    });
    expect(p.newGym).toEqual({ date: "2026-11-20", start: "18:30" });
  });

  it("?nowy=silownia bez poprawnej daty i godziny → null (widok weźmie dziś i teraz)", async () => {
    const p = await propsWidoku({
      nowy: "silownia",
      data: "x",
      godzina: "25:00",
    });
    expect(p.newGym).toEqual({ date: null, start: null });
  });

  it("?nowy=bieg bez miesiaca bierze miesiąc z daty", async () => {
    const p = await propsWidoku({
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

  it("?nowy=bieg ze złą datą i godziną → null, a jawny miesiac wygrywa", async () => {
    const p = await propsWidoku({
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

  it("?bieg= i ?usun= trafiają do widoku", async () => {
    const p = await propsWidoku({ miesiac: "2026-11", bieg: "abc", nowy: "bieg", usun: "s:xyz" });
    expect(p.runId).toBe("abc");
    expect(p.newRun).toBeNull();
    expect(p.deleteKey).toBe("s:xyz");
  });

  it("?plan= z edytora szablonu oddaje termin i szablon, a złe wartości pomija", async () => {
    const p = await propsWidoku({ plan: "2026-11-20", od: "18:00", do: "25:00", szablon: "t1", trening: "s:a" });
    expect(p.planBack).toEqual({ date: "2026-11-20", start: "18:00", end: undefined, templateId: "t1", itemKey: "s:a", run: undefined });
    expect((await propsWidoku({ plan: "jutro" })).planBack).toBeNull();
  });

  it("?plan= z rodzajem biegu niesie bieg z ekranu Dziś, a zły rodzaj i dystans pomija", async () => {
    expect((await propsWidoku({ plan: "2026-11-20", rodzaj: "long", km: "12,5" })).planBack).toMatchObject({ run: { runKind: "long", distanceText: "12,5" } });
    expect((await propsWidoku({ plan: "2026-11-20", rodzaj: "long", km: "500" })).planBack).toMatchObject({ run: { runKind: "long", distanceText: undefined } });
    expect((await propsWidoku({ plan: "2026-11-20", rodzaj: "toString" })).planBack).toMatchObject({ run: undefined });
  });
});
