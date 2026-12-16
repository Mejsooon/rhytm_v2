import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";

const { loadCalendar, loadCalendarProjects, rpc, ustawienia } = vi.hoisted(() => ({ loadCalendar: vi.fn(), loadCalendarProjects: vi.fn(), rpc: vi.fn(), ustawienia: { current: null as unknown } }));
vi.mock("@/features/modules/load-modules", () => ({ loadModules: async () => ["pieniadze", "nauka", "projekty", "podroze", "odzywianie"] }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
    from: () => ustawienia.current,
    rpc,
  }),
}));
vi.mock("@/components/controls/calendar-math", async (oryginal) => ({ ...(await oryginal<object>()), todayIso: () => "2026-11-17" }));
vi.mock("@/features/calendar/load-calendar", () => ({
  loadCalendar,
  loadCalendarProfile: async () => ({ timezone: "Europe/Warsaw", weekStart: "mon", clock: "24", currency: "zł" }),
  loadRenewals: async () => ({ items: [], sources: [] }),
  loadTerms: async () => [],
  loadPageDates: async () => [],
  minutesNow: () => 16 * 60 + 20,
}));
vi.mock("@/features/calendar/settings", () => ({ loadCalendarSettings: async () => ({ view: "tydzien" }) }));
vi.mock("@/features/habits/load-habits", () => ({ loadBlockHabits: async () => ({}) }));
vi.mock("@/features/projects/load-calendar-projects", () => ({ loadCalendarProjects }));
vi.mock("@/features/travel/load-travel", () => ({ loadTripEvents: async () => ({ context: {}, trips: [], events: [], skips: {} }) }));
vi.mock("@/features/calendar/calendar-view", () => ({ CalendarView: () => null }));

import KalendarzPage from "./page";

// Strona opakowuje dane w Suspense; wywołujemy wewnętrzny komponent serwerowy wprost
async function nowyBlok(parametry: Record<string, string>) {
  const suspense = KalendarzPage({ searchParams: Promise.resolve(parametry) }) as ReactElement<{ children: ReactElement }>;
  const wewnetrzny = suspense.props.children as ReactElement<Record<string, unknown>> & {
    type: (p: Record<string, unknown>) => Promise<ReactElement<Record<string, unknown>>>;
  };
  return (await wewnetrzny.type(wewnetrzny.props)).props.newBlock;
}

beforeEach(() => {
  vi.clearAllMocks();
  rpc.mockResolvedValue({ data: "c7", error: null });
  ustawienia.current = fakeTable({ data: { category_id: "c7" } });
  loadCalendarProjects.mockResolvedValue({
    projects: [{ id: "p1", title: "rhytm v3", status: "wip", color: 3 }],
    blockProjects: new Map(),
  });
  loadCalendar.mockResolvedValue({
    categories: [
      { id: "c1", name: "Studia", hidden: false, position: 0 },
      { id: "c2", name: "Projekty", hidden: false, position: 1 },
      { id: "c7", name: "Zmieniona nazwa", hidden: false, position: 2 },
    ],
  });
});

describe("/kalendarz?projekt=", () => {
  it("nowy blok jutro o najbliższej pełnej godzinie, z nazwą i kategorią projektów, z pochodzeniem „project”", async () => {
    expect(await nowyBlok({ projekt: "p1" })).toEqual({
      date: "2026-11-18",
      startMin: 17 * 60,
      title: "rhytm v3",
      categoryId: "c7",
      project: { id: "p1", title: "rhytm v3", status: "wip", color: 3, origin: "project" },
    });
  });

  it("kategorię zakłada albo odkrywa baza, zanim Kalendarz ją wczyta", async () => {
    const kategorie: object[] = [];
    rpc.mockImplementation(async () => {
      kategorie.push({ id: "nowa", name: "Projekty", hidden: false, position: 0 });
      return { data: "nowa", error: null };
    });
    let wczytane: object[] = [];
    loadCalendar.mockImplementation(async () => ({ categories: (wczytane = [...kategorie]) }));
    expect(await nowyBlok({ projekt: "p1" })).toMatchObject({ categoryId: "nowa" });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("project_category");
    expect(wczytane).toEqual([expect.objectContaining({ id: "nowa" })]);
  });

  it("błąd kategorii nie zatrzymuje strony: zapamiętana, a bez niej ta o nazwie „Projekty”", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { message: "x" } });
    expect(await nowyBlok({ projekt: "p1" })).toMatchObject({ categoryId: "c7" });
    ustawienia.current = fakeTable({ data: { category_id: null } });
    expect(await nowyBlok({ projekt: "p1" })).toMatchObject({ categoryId: "c2" });
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });

  it("bez projektu z listy niczego nie zapisuje", async () => {
    await nowyBlok({});
    await nowyBlok({ nowy: "blok" });
    await nowyBlok({ projekt: "nie-ma" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("projekty bloków od tego samego dnia co bloki: widok dnia czyta cały tydzień", async () => {
    await nowyBlok({ widok: "dzien", data: "2026-11-19" });
    expect(loadCalendar.mock.lastCall?.[2].from).toBe("2026-11-16");
    expect(loadCalendarProjects.mock.lastCall?.[2]).toBe("2026-11-16");
  });

  it("nieznany projekt to zwykły Kalendarz", async () => {
    expect(await nowyBlok({ projekt: "nie-ma" })).toBeNull();
  });
});
