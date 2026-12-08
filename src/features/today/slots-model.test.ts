import { describe, expect, it } from "vitest";
import { dayChoices, freeStarts, moveProposals, slotShort } from "./slots-model";

const dzis = "2026-11-17"; // wtorek
const teraz = 16 * 60 + 20;

describe("moveProposals", () => {
  it("blok 60 min z 16:00: ta sama pora, pierwsze wolne, najdłuższy wolny czas", () => {
    const p = moveProposals({
      durationMin: 60,
      sameStartMin: 960,
      busy: [{ day: dzis, startMin: 1110, endMin: 1200 }],
      today: dzis,
      nowMin: teraz,
      clock: "24",
    });
    expect(p[0]).toEqual({
      date: "2026-11-18",
      startMin: 960,
      label: "Jutro, śr 18.11 · 16:00–17:00",
      short: "śr 18.11, 16:00",
      why: "ta sama pora",
    });
    expect(p[1]).toMatchObject({ date: dzis, startMin: 1020, label: "Dziś · 17:00–18:00", why: "pierwsze wolne 1 h" });
    expect(p[2].why).toBe("najdłuższy wolny czas w tym tygodniu");
    expect(p).toHaveLength(3);
    expect(new Set(p.map((x) => `${x.date}${x.startMin}`)).size).toBe(3);
  });

  it("blok 120 min: żaden start po 21:00", () => {
    const p = moveProposals({
      durationMin: 120,
      sameStartMin: 1260,
      busy: [],
      today: dzis,
      nowMin: 20 * 60,
      clock: "24",
    });
    expect(p.length).toBeGreaterThan(0);
    for (const x of p) expect(x.startMin + 120).toBeLessThanOrEqual(1380);
  });

  it("zegar 12h i duplikaty: przy pustym kalendarzu bez powtórzeń", () => {
    const p = moveProposals({ durationMin: 60, sameStartMin: 1020, busy: [], today: dzis, nowMin: 600, clock: "12" });
    expect(p[0].label).toBe("Dziś · 5:00 PM–6:00 PM");
    expect(new Set(p.map((x) => `${x.date}${x.startMin}`)).size).toBe(p.length);
  });
});

describe("freeStarts", () => {
  it("jutro: przerwa 15:00–15:30 za krótka na 90 min", () => {
    const r = freeStarts({
      day: "2026-11-18",
      durationMin: 90,
      busy: [
        { day: "2026-11-18", startMin: 480, endMin: 900 },
        { day: "2026-11-18", startMin: 930, endMin: 1050 },
      ],
      today: dzis,
      nowMin: teraz,
    });
    expect(r).toEqual([360, 1050]);
  });

  it("dziś tylko od teraz + 15 min", () => {
    const r = freeStarts({ day: dzis, durationMin: 60, busy: [], today: dzis, nowMin: teraz });
    expect(r).toEqual([1005]);
  });
});

describe("dayChoices i slotShort", () => {
  it("6 dni z etykietami", () => {
    const d = dayChoices(dzis);
    expect(d).toHaveLength(6);
    expect(d.slice(0, 3).map((x) => x.label)).toEqual(["dziś, wt 17.11", "jutro, śr 18.11", "czw 19.11"]);
    expect(d[0].date).toBe(dzis);
  });
  it("slotShort", () => {
    expect(slotShort(dzis, 1200, dzis, "12")).toBe("dziś, 8:00 PM");
    expect(slotShort("2026-11-18", 960, dzis, "24")).toBe("śr 18.11, 16:00");
  });
});
