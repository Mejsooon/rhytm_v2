import { beforeEach, describe, expect, it, vi } from "vitest";

const { createBlock, changeOccurrence } = vi.hoisted(() => ({
  createBlock: vi.fn(),
  changeOccurrence: vi.fn(),
}));
vi.mock("@/features/calendar/actions", () => ({ createBlock, changeOccurrence }));

import type { Occurrence } from "@/features/calendar/occurrences";
import { runBulk } from "./day-plan-bulk";

const wyst = (blockId: string, key: string, over: Partial<Occurrence> = {}): Occurrence => ({
  key,
  blockId,
  date: "2026-11-17",
  startMin: 600,
  durationMin: 60,
  title: "Blok",
  categoryId: "c1",
  note: "n",
  remind: true,
  recurring: false,
  recurrence: null,
  modified: false,
  ...over,
});

describe("runBulk", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    changeOccurrence.mockResolvedValue({ ok: true });
    createBlock.mockResolvedValue({ ok: true, id: "n1" });
  });

  it("przesuń na jutro: tylko to wystąpienie, z oryginalną datą z klucza", async () => {
    const r = await runBulk("move", [wyst("b1", "b1:2026-11-16", { recurring: true })], "2026-11-17");
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-16",
      scope: "this",
      patch: { date: "2026-11-18" },
    });
    expect(r).toEqual({ done: 1, failed: 0 });
  });

  it("usuń: tylko to wystąpienie bloku z serii", async () => {
    await runBulk("delete", [wyst("b1", "b1:2026-11-17", { recurring: true })], "2026-11-17");
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-17",
      scope: "this",
      delete: true,
    });
  });

  it("duplikuj: nowy jednorazowy blok dziś, ta sama godzina, kategoria i notatka, bez serii", async () => {
    await runBulk("duplicate", [wyst("b1", "b1:2026-11-17", { recurrence: { freq: "daily" }, recurring: true })], "2026-11-17");
    expect(createBlock).toHaveBeenCalledWith({
      title: "Blok",
      categoryId: "c1",
      date: "2026-11-17",
      startMin: 600,
      durationMin: 60,
      recurrence: null,
      note: "n",
      remind: true,
    });
  });

  it("liczy nieudane i nie przerywa na pierwszym błędzie", async () => {
    changeOccurrence.mockResolvedValueOnce({ ok: false, message: "x" }).mockResolvedValueOnce({ ok: true });
    const r = await runBulk("delete", [wyst("b1", "b1:2026-11-17"), wyst("b2", "b2:2026-11-17")], "2026-11-17");
    expect(r).toEqual({ done: 1, failed: 1 });
    expect(changeOccurrence).toHaveBeenCalledTimes(2);
  });

  it("wyjątek akcji liczy się jako nieudany", async () => {
    changeOccurrence.mockRejectedValueOnce(new Error("sieć"));
    expect(await runBulk("move", [wyst("b1", "b1:2026-11-17")], "2026-11-17")).toEqual({ done: 0, failed: 1 });
  });
});
