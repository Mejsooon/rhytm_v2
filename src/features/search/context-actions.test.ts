import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";

const { getUser, from, loadCalendar, loadCalendarProfile, loadSubscriptions, loadLearnCount } = vi.hoisted(() => ({
  loadLearnCount: vi.fn(),
  getUser: vi.fn(),
  from: vi.fn(),
  loadCalendar: vi.fn(),
  loadCalendarProfile: vi.fn(),
  loadSubscriptions: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser }, from }),
}));
vi.mock("@/features/calendar/load-calendar", () => ({ loadCalendar, loadCalendarProfile, minutesNow: () => 600 }));
vi.mock("@/features/money/subscriptions", async (oryginal) => ({ ...(await oryginal<object>()), loadSubscriptions }));

vi.mock("@/features/learn/load-learn", () => ({ loadLearnCount }));

import { loadSearchContext } from "./context-actions";

type Fake = ReturnType<typeof fakeTable>;
let tables: Record<string, Fake>;

const nawyk = (id: string, name: string) => ({ id, name, created_at: "2026-01-01T00:00:00Z" });
const codziennie = (habitId: string) => ({ id: `s-${habitId}`, habit_id: habitId, schedule_type: "daily", weekdays: [], times_per_week: null, valid_from: "2026-01-01" });
// Odhaczenia od wczoraj wstecz: seria = n dni
const odhaczenia = (habitId: string, n: number) =>
  Array.from({ length: n }, (_, i) => ({ habit_id: habitId, date: `2026-11-${String(25 - i).padStart(2, "0")}` }));

// Dziś: czwartek 2026-11-26
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-26T10:00:00Z"));
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  loadCalendarProfile.mockResolvedValue({ timezone: "Europe/Warsaw", weekStart: "mon", clock: "24", currency: "€" });
  loadCalendar.mockResolvedValue({ blocks: [], exceptions: [], tasks: [], categories: [], sport: [], profile: {} });
  loadSubscriptions.mockResolvedValue(null);
  loadLearnCount.mockResolvedValue(0);
  tables = {
    habits: fakeTable({ data: [] }),
    habit_schedules: fakeTable({ data: [] }),
    habit_checks: fakeTable({ data: [] }),
    workout_templates: fakeTable({ data: [] }),
    pages: fakeTable({ data: [] }),
    learn_books: fakeTable({ data: [] }),
    learn_courses: fakeTable({ data: [] }),
  };
  from.mockImplementation((nazwa: string) => tables[nazwa]);
});

const NAUKA = { title: "Nauka", meta: "moduł", href: "/nauka" };

describe("loadSearchContext", () => {
  it("bez zalogowania: ok false", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    const wynik = await loadSearchContext();
    expect(wynik.ok).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });

  it("nawyki malejąco po serii, maks. 5", async () => {
    const ids = ["h1", "h2", "h3", "h4", "h5", "h6"];
    tables.habits = fakeTable({ data: ids.map((id) => nawyk(id, `Nawyk ${id}`)) });
    tables.habit_schedules = fakeTable({ data: ids.map(codziennie) });
    tables.habit_checks = fakeTable({ pages: [ids.flatMap((id, i) => odhaczenia(id, i + 1))] });
    const wynik = await loadSearchContext();
    if (!wynik.ok) throw new Error(wynik.message);
    const nawyki = wynik.groups.find((g) => g.scope === "hab");
    expect(nawyki?.title).toBe("Nawyki");
    expect(nawyki?.items.map((i) => i.title)).toEqual(["Nawyk h6", "Nawyk h5", "Nawyk h4", "Nawyk h3", "Nawyk h2"]);
    expect(nawyki?.items[0]).toEqual({ title: "Nawyk h6", meta: "codziennie · seria 6 dni", href: "/nawyki/h6" });
    expect(tables.habit_checks.eq).toHaveBeenCalledWith("user_id", "u1");
  });

  it("Pieniądze: suma miesięczna i najbliższe odnowienie", async () => {
    loadSubscriptions.mockResolvedValue({
      hidden: false,
      subs: [
        { name: "Netflix", active: true, price: 4300, cycle: "month", next: "2026-11-27", days: 1 },
        { name: "Strava", active: true, price: 24000, cycle: "year", next: "2027-02-10", days: 76 },
        { name: "Disney+", active: false, price: 3799, cycle: "month", next: "2026-11-26", days: 0 },
      ],
    });
    const wynik = await loadSearchContext();
    if (!wynik.ok) throw new Error(wynik.message);
    expect(wynik.groups.find((g) => g.scope === "mod")?.items).toEqual([
      { title: "Pieniądze", meta: "2 aktywne subskrypcje · 63,00 € / mies.", href: "/pieniadze" },
      { title: "Netflix", meta: "Subskrypcje · 43,00 € · odnowienie jutro", href: "/pieniadze/subskrypcje" },
      { title: "Nauka", meta: "moduł", href: "/nauka" },
    ]);
  });

  it("Pieniądze bez aktywnych subskrypcji i przed pierwszym wejściem: sam moduł, bez sumy", async () => {
    const modul = [{ scope: "mod", title: "Moduły", items: [{ title: "Pieniądze", meta: "moduł", href: "/pieniadze" }, NAUKA] }];
    expect(await loadSearchContext()).toEqual({ ok: true, groups: modul });
    loadSubscriptions.mockResolvedValue({ hidden: false, subs: [{ name: "A", active: false, price: 100, cycle: "month", next: "2026-11-27", days: 1 }] });
    expect(await loadSearchContext()).toEqual({ ok: true, groups: modul });
  });

  it("ukryty moduł i błąd odczytu: bez pozycji Subskrypcji, reszta działa", async () => {
    const samaNauka = [{ scope: "mod", title: "Moduły", items: [NAUKA] }];
    loadSubscriptions.mockResolvedValue({ hidden: true, subs: [{ name: "A", active: true, price: 100, cycle: "month", next: "2026-11-27", days: 1 }] });
    expect(await loadSearchContext()).toEqual({ ok: true, groups: samaNauka });
    loadSubscriptions.mockRejectedValue(new Error("x"));
    expect(await loadSearchContext()).toEqual({ ok: true, groups: samaNauka });
  });

  it("Nauka: liczba w toku przy module oraz czytane książki i kursy w trakcie; błąd nie psuje reszty", async () => {
    loadLearnCount.mockResolvedValue(2);
    tables.learn_books = fakeTable({ data: [{ title: "Diuna", author: "Frank Herbert", status: "now" }] });
    tables.learn_courses = fakeTable({ data: [{ id: "c1", title: "Sieci", platform: "Udemy", status: "active" }] });
    const wynik = await loadSearchContext();
    if (!wynik.ok) throw new Error(wynik.message);
    expect(wynik.groups.find((g) => g.scope === "mod")?.items[1]).toEqual({ title: "Nauka", meta: "2 w toku", href: "/nauka" });
    expect(wynik.groups.find((g) => g.scope === "learn")).toEqual({
      scope: "learn",
      title: "Nauka",
      items: [
        { title: "Diuna", meta: "Frank Herbert · Czytam", href: "/nauka" },
        { title: "Sieci", meta: "Udemy · W trakcie", href: "/nauka/kursy?kurs=c1" },
      ],
    });
    loadLearnCount.mockRejectedValue(new Error("x"));
    tables.learn_books = fakeTable({ error: { message: "x" } });
    tables.learn_courses = fakeTable({ error: { message: "x" } });
    expect(await loadSearchContext()).toMatchObject({ ok: true, groups: [{ items: [{ title: "Pieniądze" }, NAUKA] }] });
  });

  it("hasła i dawna strona Książek nie trafiają do kontekstu", async () => {
    tables.pages = fakeTable({
      data: [
        { id: "p1", title: "Projekty", is_system: false, template_key: null, page_blocks: [{ page_rows: [{ count: 11 }] }] },
        { id: "p3", title: "Moje książki", is_system: false, template_key: "books", page_blocks: [{ page_rows: [{ count: 4 }] }] },
        // Gdyby baza zwróciła stronę systemową Hasła, i tak jej nie pokazujemy
        { id: "p2", title: "Hasła", is_system: true, template_key: "passwords", page_blocks: [{ page_rows: [{ count: 3 }] }] },
      ],
    });
    const wynik = await loadSearchContext();
    if (!wynik.ok) throw new Error(wynik.message);
    expect(tables.pages.eq).toHaveBeenCalledWith("is_system", false);
    expect(wynik.groups.find((g) => g.scope === "mod")?.items).toEqual([
      { title: "Pieniądze", meta: "moduł", href: "/pieniadze" },
      NAUKA,
      { title: "Projekty", meta: "11 pozycji", href: "/strony/p1" },
    ]);
    expect(JSON.stringify(wynik)).not.toContain("Hasła");
  });
});
