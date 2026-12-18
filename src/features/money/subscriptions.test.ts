import { describe, expect, it } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";
import { loadSubscriptions, readSubscriptions, renewalsBetween, subsTotals } from "./subscriptions";
import { TODAY, FIELDS, field, TIME_ZONE, SUB_ROWS, row } from "./test-data";

describe("readSubscriptions", () => {
  it("reads a row: cents, the nearest due date, days, initials, kind and account", () => {
    const [s] = readSubscriptions(
      FIELDS,
      [row("x", { n: "Google One 2 TB", p: { amount: 46.99, cycle: "month" }, r: "2026-10-20", k: "Chmura", a: true }, { accountId: "k1", remind: false })],
      TODAY,
      TIME_ZONE,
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

  it("one added on 1.12 at 00:30 in Warsaw has the day 1.12", () => {
    const [s] = readSubscriptions(FIELDS, [row("x", { n: "A" }, { createdAt: "2026-11-30T23:30:00+00:00" })], TODAY, TIME_ZONE);
    expect(s.createdOn).toBe("2026-12-01");
  });

  it("an empty row: fallback name, kind \"Inne\", no price or due date; a deleted one does not count", () => {
    const subs = readSubscriptions(FIELDS, [row("x", {}), row("y", { n: "Y" }, { deletedAt: "2026-11-01" })], TODAY, TIME_ZONE);
    expect(subs).toHaveLength(1);
    expect(subs[0]).toMatchObject({ name: "Bez nazwy", kind: { id: null, label: "Inne" }, price: null, next: null, days: null, active: false, soon: false });
  });

  it("own columns before the fixed ones do not replace the price, renewal or kind", () => {
    const ownFields = [field({ id: "x1", type: "recurring", name: "Rabat", config: { system: false } }), field({ id: "x2", type: "renewal", name: "Próba", config: { system: false } }), field({ id: "x3", type: "select", name: "Osoba", config: { system: false, options: [{ id: "o", label: "Ja", color: "" }] } })];
    const [s] = readSubscriptions([...ownFields, ...FIELDS], [row("x", { n: "A", p: { amount: 5, cycle: "month" }, r: "2026-11-20", a: true, x1: { amount: 1, cycle: "year" }, x2: "2026-11-30", x3: "o", k: "Praca" })], TODAY, TIME_ZONE);
    expect(s).toMatchObject({ price: 500, cycle: "month", next: "2026-11-20", kind: { label: "Praca" } });
  });
});

describe("sums and renewals", () => {
  it("the monthly sum from the mockup = 51779 gr", () => {
    const sum = subsTotals(readSubscriptions(FIELDS, SUB_ROWS, TODAY, TIME_ZONE));
    expect(sum).toMatchObject({ monthly: 51779, yearly: 621350, active: 12 });
    expect(sum.next?.name).toBe("Netflix");
  });

  it("no price, price 0 and no date: counts as active, creates no renewals", () => {
    const subs = readSubscriptions(
      FIELDS,
      [
        row("1", { n: "Bez ceny", r: "2026-11-18", a: true }),
        row("2", { n: "Zero", p: { amount: 0, cycle: "month" }, r: "2026-11-18", a: true }),
        row("3", { n: "Bez daty", p: { amount: 10, cycle: "month" }, a: true }),
      ],
      TODAY,
      TIME_ZONE,
    );
    expect(subs.map((s) => s.price)).toEqual([null, null, 1000]);
    expect(subsTotals(subs)).toEqual({ monthly: 1000, yearly: 12000, active: 3, next: null });
    expect(renewalsBetween(subs, "2026-11-01", "2027-11-01")).toEqual([]);
  });

  it("31 January → 28 February → 31 March", () => {
    const subs = readSubscriptions(FIELDS, [row("1", { n: "A", p: { amount: 10, cycle: "month" }, r: "2027-01-31", a: true })], TODAY, TIME_ZONE);
    expect(renewalsBetween(subs, "2027-01-01", "2027-03-31").map((o) => o.date)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
  });

  it("a paused one gives no renewals; the rest ascending by date", () => {
    const renewals = renewalsBetween(readSubscriptions(FIELDS, SUB_ROWS, TODAY, TIME_ZONE), "2027-01-01", "2027-01-05");
    expect(renewals.map((o) => [o.sub.name, o.date])).toEqual([
      ["Siłownia — karnet", "2027-01-01"],
      ["Spotify", "2027-01-02"],
      ["Claude Pro", "2027-01-05"],
    ]);
  });
});

describe("loadSubscriptions", () => {
  const page = {
    id: "s",
    hidden: false,
    page_blocks: [{ id: "b", page_fields: FIELDS.map((f) => ({ id: f.id, name: f.name, type: f.type, config: f.config, position: f.position, is_title: f.isTitle })) }],
  };
  const dbRow = (id: string) => ({
    id,
    values: { n: "Netflix", p: { amount: 43, cycle: "month" }, r: "2026-11-18", a: true },
    position: 0,
    deleted_at: null,
    updated_at: null,
    created_at: "2026-10-05T12:00:00+00:00",
    remind: true,
    money_subscriptions: { account_id: "k1" },
  });
  const client = (pages: ReturnType<typeof fakeTable>, page_rows: ReturnType<typeof fakeTable>) =>
    ({ from: (t: string) => (t === "pages" ? pages : page_rows) }) as never;

  it("reads only the system page, rows in pages of 1000", async () => {
    const pages = fakeTable({ single: page });
    const result = await loadSubscriptions(
      client(pages, fakeTable({ pages: [Array.from({ length: 1000 }, (_, i) => dbRow(`w${i}`)), [dbRow("last")]] })),
      "u1",
      TODAY,
      TIME_ZONE,
    );
    expect(pages.eq).toHaveBeenCalledWith("is_system", true);
    expect(pages.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(result).toMatchObject({ pageId: "s", blockId: "b", hidden: false });
    expect(result?.subs).toHaveLength(1001);
    expect(result?.subs[1000]).toMatchObject({ rowId: "last", price: 4300, accountId: "k1" });
  });

  it("without the system page null, and a read error throws (it is not \"no module\")", async () => {
    expect(await loadSubscriptions(client(fakeTable({ data: null }), fakeTable()), "u1", TODAY, TIME_ZONE)).toBeNull();
    const pages = fakeTable({ single: page });
    await loadSubscriptions(client(pages, fakeTable()), "u1", TODAY, TIME_ZONE, "s");
    expect(pages.eq).toHaveBeenCalledWith("id", "s");
    await expect(loadSubscriptions(client(fakeTable({ error: { message: "x" } }), fakeTable()), "u1", TODAY, TIME_ZONE)).rejects.toThrow("x");
    await expect(loadSubscriptions(client(fakeTable({ single: page }), fakeTable({ error: { message: "y" } })), "u1", TODAY, TIME_ZONE)).rejects.toThrow("y");
  });
});
