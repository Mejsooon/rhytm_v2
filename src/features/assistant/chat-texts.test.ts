import { describe, expect, it } from "vitest";

import { dayTitle, fromDay, onDay, readingText } from "./chat-texts";

describe("chat texts", () => {
  it("the day when the limit starts again, in both forms", () => {
    expect(onDay("2026-12-01")).toBe("we wtorek 1.12");
    expect(fromDay("2027-01-01")).toBe("od piątku 1.01");
  });

  it("the day of a message follows the time zone", () => {
    const clock = { timezone: "Europe/Warsaw", today: "2026-11-17", weekStart: "mon", clock: "24" } as const;
    expect(dayTitle("2026-11-16T23:30:00Z", clock)).toBe("Dziś, 00:30");
    expect(dayTitle("2026-11-13T20:30:00Z", clock)).toBe("Piątek 13.11, 21:30");
  });

  it("what the assistant is reading", () => {
    expect(readingText([], false, true)).toBe("Dobieram dane…");
    expect(readingText([], false, false)).toBe("Czytam rozmowę…");
    expect(readingText(["projects", "calendar"], false, true)).toBe("Czytam Projekty i Kalendarz…");
    expect(readingText(["sleep", "sport", "learn"], false, true)).toBe("Czytam Sen, Sport i Naukę…");
    expect(readingText(["sleep"], true, true)).toBe("Porównuję dane z całego miesiąca…");
  });
});
