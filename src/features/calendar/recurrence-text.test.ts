import { describe, expect, it } from "vitest";
import { describeRecurrence, recurrenceBadge } from "./recurrence-text";

const TASKS_NOTE = "Każde powtórzenie ma własną, pustą listę zadań.";

describe("describeRecurrence", () => {
  it("no repetition", () => {
    expect(describeRecurrence(null, "2026-11-17")).toBe(
      `Jednorazowy blok. ${TASKS_NOTE}`,
    );
  });
  it("daily", () => {
    expect(describeRecurrence({ freq: "daily" }, "2026-11-17")).toBe(
      `Każdego dnia, bez końca. ${TASKS_NOTE}`,
    );
  });
  it("weekdays", () => {
    expect(describeRecurrence({ freq: "weekdays" }, "2026-11-17")).toBe(
      `Pon–pt, bez końca. ${TASKS_NOTE}`,
    );
  });
  it("weekly with an end (2026-11-17 is a Tuesday)", () => {
    expect(
      describeRecurrence({ freq: "weekly", until: "2027-01-31" }, "2026-11-17"),
    ).toBe(
      "Co tydzień we wtorki, do 31.01.2027. Każde powtórzenie ma własną, pustą listę zadań.",
    );
  });
  it("weekly without an end, another weekday", () => {
    expect(describeRecurrence({ freq: "weekly" }, "2026-11-16")).toBe(
      `Co tydzień w poniedziałki, bez końca. ${TASKS_NOTE}`,
    );
  });
  it("custom days", () => {
    expect(
      describeRecurrence(
        { freq: "custom", byWeekday: [1, 3], until: "2027-01-31" },
        "2026-11-17",
      ),
    ).toBe(`Co tydzień w dni: pn, śr, do 31.01.2027. ${TASKS_NOTE}`);
  });
});

describe("describeRecurrence — missing data", () => {
  it("custom without days does not give \"w dni: ,\"", () => {
    expect(describeRecurrence({ freq: "custom" }, "2026-11-17")).toBe(
      `Co tydzień, bez końca. ${TASKS_NOTE}`,
    );
    expect(
      describeRecurrence({ freq: "custom", byWeekday: [] }, "2026-11-17"),
    ).toBe(`Co tydzień, bez końca. ${TASKS_NOTE}`);
  });
  it("weekly on Sunday", () => {
    expect(describeRecurrence({ freq: "weekly" }, "2026-11-22")).toBe(
      `Co tydzień w niedziele, bez końca. ${TASKS_NOTE}`,
    );
  });
});

describe("recurrenceBadge", () => {
  it("labels", () => {
    expect(recurrenceBadge({ freq: "weekly" })).toBe("↻ co tydzień");
    expect(recurrenceBadge({ freq: "daily" })).toBe("↻ codziennie");
    expect(recurrenceBadge({ freq: "weekdays" })).toBe("↻ dni robocze");
    expect(recurrenceBadge({ freq: "custom", byWeekday: [1] })).toBe(
      "↻ własne",
    );
  });
});
