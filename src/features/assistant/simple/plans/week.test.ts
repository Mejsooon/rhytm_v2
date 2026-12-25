import { describe, expect, it } from "vitest";

import { block, calendar, plan } from "../../changes/test-data";
import { buildWeek, weekSchema } from "./week";

type Input = Parameters<typeof buildWeek>[0];
const entry = (date: string, start: string, o: Partial<Input["blocks"][number]> = {}) => ({ date, start, minutes: 60, title: "Praca", reason: "bo tak", ...o });
const input = (blocks: Input["blocks"], o: Partial<Input> = {}): Input => ({ from: "2026-11-18", days: 3, blocks, ...o });

describe("buildWeek", () => {
  it("builds the form, sorted, with the fixed minutes per day and the project", () => {
    const list = plan(calendar({ blocks: [block("noc", "Nocny", "2026-11-18T23:00", 120)], sport: [] }));
    const built = buildWeek(input([entry("2026-11-19", "10:00"), entry("2026-11-18", "12:00", { title: "Makieta", project: "Q1", reason: "termin" })]), list);
    if ("problems" in built) throw new Error(built.problems.join(" "));
    expect(built.form.days).toEqual(["2026-11-18", "2026-11-19", "2026-11-20"]);
    // the part of the night block after midnight belongs to the next day
    expect(built.form.fixed).toEqual([60, 60, 0]);
    expect(built.form.items.map((i) => i.name)).toEqual(["Makieta", "Praca"]);
    expect(built.form.items[0]).toMatchObject({ detail: "termin", projectId: "fanaberia" });
    expect(built.form.items[0].slots[0]).toEqual({ date: "2026-11-18", startMin: 720, durationMin: 60 });
    expect(built.form.items[0].slots).toHaveLength(2);
    expect(built.text).toContain("nowe 1 h, już zajęte 1 h");
  });

  it("keeps a title and a reason in one line, and an empty reason empty", () => {
    const built = buildWeek(input([entry("2026-11-18", "12:00", { title: "Makieta\nstrony", reason: " termin\n\npon. 23.11 " }), entry("2026-11-19", "12:00", { reason: "" })]), plan());
    if ("problems" in built) throw new Error(built.problems.join(" "));
    expect(built.form.items.map(({ name, detail }) => [name, detail])).toEqual([["Makieta strony", "termin pon. 23.11"], ["Praca", ""]]);
  });

  it("says which items have no second time", () => {
    const list = plan(calendar({ blocks: [block("rano", "Rano", "2026-11-18T07:00", 120), block("potem", "Potem", "2026-11-18T10:00", 13 * 60)], sport: [] }));
    const built = buildWeek(input([entry("2026-11-18", "09:00", { title: "Sam jeden" })], { days: 1 }), list);
    expect("form" in built && built.form.items[0].slots).toHaveLength(1);
    expect("text" in built && built.text).toMatch(/Sam jeden/);
  });

  it("returns every problem at once, naming the block", () => {
    const built = buildWeek(
      input(
        [
          entry("2026-11-18", "10:00", { title: "Na kodzie" }),
          entry("2026-11-19", "11:00", { title: "Pierwszy" }),
          entry("2026-11-19", "11:30", { title: "Drugi" }),
          entry("2026-11-17", "08:00", { title: "Wczoraj" }),
          entry("2026-11-25", "10:00", { title: "Za daleko" }),
          entry("2026-11-20", "10:00", { title: "Bez projektu", project: "Q9" }),
        ],
        { from: "2026-11-17", days: 4 },
      ),
      plan(),
    );
    if (!("problems" in built)) throw new Error("expected problems");
    const text = built.problems.join("\n");
    expect(text).toMatch(/Na kodzie.*rhytm — kod/);
    expect(text).toMatch(/Pierwszy.*Drugi|Drugi.*Pierwszy/);
    expect(text).toMatch(/Wczoraj.*przeszłość/);
    expect(text).toMatch(/Za daleko.*poza/);
    expect(text).toMatch(/Bez projektu.*Q9/);
  });

  it("keeps a day free in a full week", () => {
    const week = ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"];
    const built = buildWeek({ from: "2026-11-23", days: 7, blocks: week.map((d) => entry(d, "10:00")) }, plan());
    expect("problems" in built && built.problems.join(" ")).toMatch(/bez nowych bloków/);
    const ok = buildWeek({ from: "2026-11-23", days: 7, blocks: week.slice(1).map((d) => entry(d, "10:00")) }, plan());
    if ("problems" in ok) throw new Error(ok.problems.join(" "));
    // a second time never fills the free day
    expect(ok.form.items.flatMap((i) => i.slots).some((s) => s.date === "2026-11-23")).toBe(false);
  });

  it("keeps the category of a block that a correction repeats without it, and takes it off when asked", () => {
    const list = { ...plan(), categories: [{ id: "work", name: "Praca" }] };
    const build = (category: string | undefined, last?: Parameters<typeof buildWeek>[2]) => {
      const built = buildWeek(input([entry("2026-11-18", "12:00", { title: "Makieta", category })]), list, last);
      if ("problems" in built) throw new Error(built.problems.join(" "));
      return built.form;
    };
    const first = build("praca");
    expect(first.items[0].categoryId).toBe("work");
    expect(build(undefined, first).items[0].categoryId).toBe("work");
    expect(build("", first).items[0].categoryId).toBeUndefined();
    expect(buildWeek(input([entry("2026-11-18", "12:00", { category: "Zdrowie" })]), list)).toEqual({ problems: [expect.stringContaining("Nie ma kategorii „Zdrowie”. Są: Praca")] });
  });

  it("does not accept more than 7 days or 14 blocks", () => {
    expect(weekSchema.safeParse(input([entry("2026-11-18", "10:00")], { days: 8 })).success).toBe(false);
    expect(weekSchema.safeParse(input(Array.from({ length: 15 }, () => entry("2026-11-18", "10:00")))).success).toBe(false);
  });

  it("keeps the project of a block that a correction repeats without it", () => {
    const first = buildWeek(input([entry("2026-11-18", "12:00", { title: "Makieta", project: "Q1" })]), plan());
    if ("problems" in first) throw new Error(first.problems.join(" "));
    const { projectId } = first.form.items[0];
    expect(projectId).toBeTruthy();
    const next = buildWeek(input([entry("2026-11-19", "11:00", { title: "Makieta" }), entry("2026-11-20", "11:00", { title: "Inny" })]), plan(), first.form);
    if ("problems" in next) throw new Error(next.problems.join(" "));
    expect(next.form.items.map((i) => i.projectId)).toEqual([projectId, undefined]);
  });
});
