import { describe, expect, it } from "vitest";

import { groupConversations, type ChatClock } from "./conversation-groups";
import type { ConversationSummary } from "./load-conversations";

// Thursday
const clock: ChatClock = { timezone: "Europe/Warsaw", today: "2026-12-17", weekStart: "mon", clock: "24" };
const entry = (lastMessageAt: string, title = lastMessageAt): ConversationSummary => ({ id: lastMessageAt, title, sources: [], lastMessageAt, preview: "", isNew: false });
const shown = (entries: ConversationSummary[], o: Partial<ChatClock> = {}, query = "") =>
  groupConversations(entries, { ...clock, ...o }, query).map((g) => [g.title, ...g.items.map((i) => i.when)]);

describe("groupConversations", () => {
  it("today shows the time, this week the day, earlier the date", () => {
    expect(shown([entry("2026-12-17T15:24:00Z"), entry("2026-12-14T09:00:00Z"), entry("2026-12-13T09:00:00Z"), entry("2025-11-05T09:00:00Z")])).toEqual([
      ["Dziś", "16:24"],
      ["W tym tygodniu", "pon."],
      ["Wcześniej", "13.12", "5.11.2025"],
    ]);
  });

  it("days follow the profile's time zone", () => {
    const entries = [entry("2026-12-16T23:30:00Z")];
    expect(shown(entries)).toEqual([["Dziś", "00:30"]]);
    expect(shown(entries, { timezone: "America/New_York" })).toEqual([["W tym tygodniu", "śr."]]);
  });

  it("the week starts on the day from the profile", () => {
    const sunday = [entry("2026-12-13T12:00:00Z")];
    expect(shown(sunday)).toEqual([["Wcześniej", "13.12"]]);
    expect(shown(sunday, { weekStart: "sun" })).toEqual([["W tym tygodniu", "niedz."]]);
  });

  it("an answer after midnight on a screen loaded the day before is still today", () => {
    expect(shown([entry("2026-12-18T00:05:00Z")])).toEqual([["Dziś", "01:05"]]);
  });

  it("search ignores case and Polish letters and drops empty groups", () => {
    const entries = [entry("2026-12-17T10:00:00Z", "Łatwiejszy poranek"), entry("2026-12-14T10:00:00Z", "Wydatki")];
    expect(shown(entries, {}, " latw ")).toEqual([["Dziś", "11:00"]]);
    expect(shown(entries, {}, "sen")).toEqual([]);
  });
});
