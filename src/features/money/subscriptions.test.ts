import { describe, expect, it } from "vitest";

import type { PageField } from "@/features/pages/fields";
import { fakeTable } from "@/test-utils/fake-supabase";
import { loadSubscriptions, readSubscriptions, renewalsBetween, subsTotals, type SubscriptionRow } from "./subscriptions";

const pole = (o: Partial<PageField> & Pick<PageField, "id" | "type" | "name">): PageField => ({ position: 0, isTitle: false, ...o, config: { system: true, ...o.config } });
const POLA: PageField[] = [
  pole({ id: "n", type: "text", name: "Nazwa", isTitle: true, config: { empty_label: "Bez nazwy" } }),
  pole({ id: "p", type: "recurring", name: "Kwota cykliczna", config: { default_cycle: "month" } }),
  pole({ id: "r", type: "renewal", name: "Data odnowienia", config: { cycle_field_id: "p", active_field_id: "a" } }),
  pole({
    id: "k",
    type: "select",
    name: "Kategoria",
    config: { options: ["Rozrywka", "Praca", "Chmura", "Zdrowie", "Sport", "Nauka"].map((label) => ({ id: label, label, color: "" })) },
  }),
  pole({ id: "a", type: "checkbox", name: "Aktywna" }),
];
const wiersz = (id: string, values: Record<string, unknown>, o: Partial<SubscriptionRow> = {}): SubscriptionRow => ({
  id,
  values,
  position: 0,
  deletedAt: null,
  createdAt: "2026-10-05T12:00:00+00:00",
  remind: true,
  accountId: null,
  ...o,
});

// BASE z makiety CMMoneySubs: nazwa, cena, cykl, odnowienie, rodzaj, aktywna
const SUBS0 = (
  [
    ["Netflix", 43, "month", "2026-11-18", "Rozrywka", true],
    ["YouTube Premium", 29.99, "month", "2026-11-24", "Rozrywka", true],
    ["iCloud+", 4.99, "month", "2026-12-15", "Chmura", true],
    ["Siłownia — karnet", 129, "month", "2026-12-01", "Zdrowie", true],
    ["Spotify", 23.99, "month", "2026-12-02", "Rozrywka", true],
    ["Claude Pro", 99, "month", "2026-12-05", "Praca", true],
    ["GitHub Copilot", 40, "month", "2026-12-08", "Praca", true],
    ["Google One 2 TB", 46.99, "month", "2026-12-12", "Chmura", true],
    ["Disney+", 37.99, "month", "2027-01-03", "Rozrywka", false],
    ["Strava", 249.99, "year", "2027-02-10", "Sport", true],
    ["Framer Mini", 600, "year", "2027-03-14", "Praca", true],
    ["Duolingo Super", 239.99, "year", "2027-04-20", "Nauka", true],
    ["Domena .photo", 120, "year", "2027-06-09", "Praca", true],
  ] as const
).map(([n, amount, cycle, r, k, a], i) => wiersz(`s${i + 1}`, { n, p: { amount, cycle }, r, k, a }));
const DZIS = "2026-11-17";
const STREFA = "Europe/Warsaw";

describe("readSubscriptions", () => {
  it("czyta wiersz: grosze, najbliższy termin, dni, inicjały, rodzaj i konto", () => {
    const [s] = readSubscriptions(
      POLA,
      [wiersz("x", { n: "Google One 2 TB", p: { amount: 46.99, cycle: "month" }, r: "2026-10-20", k: "Chmura", a: true }, { accountId: "k1", remind: false })],
      DZIS,
      STREFA,
    );
    expect(s).toEqual({
      rowId: "x",
      name: "Google One 2 TB",
      initials: "GO",
      kind: { id: "Chmura", label: "Chmura" },
      price: 4699,
      cycle: "month",
      anchor: "2026-10-20",
      next: "2026-11-20",
      days: 3,
      active: true,
      soon: true,
      remind: false,
      accountId: "k1",
      createdOn: "2026-10-05",
    });
  });

  it("dodana 1.12 o 00:30 w Warszawie ma dzień 1.12", () => {
    const [s] = readSubscriptions(POLA, [wiersz("x", { n: "A" }, { createdAt: "2026-11-30T23:30:00+00:00" })], DZIS, STREFA);
    expect(s.createdOn).toBe("2026-12-01");
  });

  it("pusty wiersz: nazwa zastępcza, rodzaj „Inne”, bez ceny i terminu; usunięty się nie liczy", () => {
    const subs = readSubscriptions(POLA, [wiersz("x", {}), wiersz("y", { n: "Y" }, { deletedAt: "2026-11-01" })], DZIS, STREFA);
    expect(subs).toHaveLength(1);
    expect(subs[0]).toMatchObject({ name: "Bez nazwy", kind: { id: null, label: "Inne" }, price: null, next: null, days: null, active: false, soon: false });
  });

  it("własne kolumny przed stałymi nie podmieniają ceny, odnowienia ani rodzaju", () => {
    const wlasne = [pole({ id: "x1", type: "recurring", name: "Rabat", config: { system: false } }), pole({ id: "x2", type: "renewal", name: "Próba", config: { system: false } }), pole({ id: "x3", type: "select", name: "Osoba", config: { system: false, options: [{ id: "o", label: "Ja", color: "" }] } })];
    const [s] = readSubscriptions([...wlasne, ...POLA], [wiersz("x", { n: "A", p: { amount: 5, cycle: "month" }, r: "2026-11-20", a: true, x1: { amount: 1, cycle: "year" }, x2: "2026-11-30", x3: "o", k: "Praca" })], DZIS, STREFA);
    expect(s).toMatchObject({ price: 500, cycle: "month", next: "2026-11-20", kind: { label: "Praca" } });
  });
});

describe("sumy i odnowienia", () => {
  it("suma miesięczna z makiety = 51779 gr", () => {
    const suma = subsTotals(readSubscriptions(POLA, SUBS0, DZIS, STREFA));
    expect(suma).toMatchObject({ monthly: 51779, yearly: 621350, active: 12 });
    expect(suma.next?.name).toBe("Netflix");
  });

  it("bez ceny, z ceną 0 i bez daty: liczy się jako aktywna, nie tworzy odnowienia", () => {
    const subs = readSubscriptions(
      POLA,
      [
        wiersz("1", { n: "Bez ceny", r: "2026-11-18", a: true }),
        wiersz("2", { n: "Zero", p: { amount: 0, cycle: "month" }, r: "2026-11-18", a: true }),
        wiersz("3", { n: "Bez daty", p: { amount: 10, cycle: "month" }, a: true }),
      ],
      DZIS,
      STREFA,
    );
    expect(subs.map((s) => s.price)).toEqual([null, null, 1000]);
    expect(subsTotals(subs)).toEqual({ monthly: 1000, yearly: 12000, active: 3, next: null });
    expect(renewalsBetween(subs, "2026-11-01", "2027-11-01")).toEqual([]);
  });

  it("31 stycznia → 28 lutego → 31 marca", () => {
    const subs = readSubscriptions(POLA, [wiersz("1", { n: "A", p: { amount: 10, cycle: "month" }, r: "2027-01-31", a: true })], DZIS, STREFA);
    expect(renewalsBetween(subs, "2027-01-01", "2027-03-31").map((o) => o.date)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
  });

  it("wstrzymana nie daje odnowień; pozostałe rosnąco po dacie", () => {
    const odnowienia = renewalsBetween(readSubscriptions(POLA, SUBS0, DZIS, STREFA), "2027-01-01", "2027-01-05");
    expect(odnowienia.map((o) => [o.sub.name, o.date])).toEqual([
      ["Siłownia — karnet", "2027-01-01"],
      ["Spotify", "2027-01-02"],
      ["Claude Pro", "2027-01-05"],
    ]);
  });
});

describe("loadSubscriptions", () => {
  const strona = {
    id: "s",
    hidden: false,
    page_blocks: [{ id: "b", page_fields: POLA.map((f) => ({ id: f.id, name: f.name, type: f.type, config: f.config, position: f.position, is_title: f.isTitle })) }],
  };
  const wBazie = (id: string) => ({
    id,
    values: { n: "Netflix", p: { amount: 43, cycle: "month" }, r: "2026-11-18", a: true },
    position: 0,
    deleted_at: null,
    updated_at: null,
    created_at: "2026-10-05T12:00:00+00:00",
    remind: true,
    money_subscriptions: { account_id: "k1" },
  });
  const klient = (pages: ReturnType<typeof fakeTable>, page_rows: ReturnType<typeof fakeTable>) =>
    ({ from: (t: string) => (t === "pages" ? pages : page_rows) }) as never;

  it("czyta tylko stronę systemową, wiersze stronami po 1000", async () => {
    const pages = fakeTable({ single: strona });
    const wynik = await loadSubscriptions(
      klient(pages, fakeTable({ pages: [Array.from({ length: 1000 }, (_, i) => wBazie(`w${i}`)), [wBazie("ost")]] })),
      "u1",
      DZIS,
      STREFA,
    );
    expect(pages.eq).toHaveBeenCalledWith("is_system", true);
    expect(pages.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(wynik).toMatchObject({ pageId: "s", blockId: "b", hidden: false });
    expect(wynik?.subs).toHaveLength(1001);
    expect(wynik?.subs[1000]).toMatchObject({ rowId: "ost", price: 4300, accountId: "k1" });
  });

  it("bez strony systemowej null, a błąd odczytu rzuca (to nie „brak modułu”)", async () => {
    expect(await loadSubscriptions(klient(fakeTable({ data: null }), fakeTable()), "u1", DZIS, STREFA)).toBeNull();
    await expect(loadSubscriptions(klient(fakeTable({ error: { message: "x" } }), fakeTable()), "u1", DZIS, STREFA)).rejects.toThrow("x");
    await expect(loadSubscriptions(klient(fakeTable({ single: strona }), fakeTable({ error: { message: "y" } })), "u1", DZIS, STREFA)).rejects.toThrow("y");
  });
});
