import { describe, expect, it } from "vitest";

import type { ChangeView } from "./changes/change-store";
import { historyForModel, withChanges, type StoredMessage } from "./history";

const message = (role: string, text: string, o: Partial<StoredMessage> = {}): StoredMessage => ({ role, text, status: "done", sources: [], ...o });

describe("historyForModel", () => {
  it("keeps user texts and finished answers, without markers", () => {
    expect(historyForModel([message("user", "Jak śpię?"), message("assistant", "Średnio 7 h [[N1]][[N2]]. [[X1]] Dobrze.", { sources: ["sleep"] })], ["sleep"])).toEqual([
      { role: "user", text: "Jak śpię?" },
      { role: "assistant", text: "Średnio 7 h. Dobrze." },
    ]);
  });

  it("drops answers that used a source which is not allowed now", () => {
    const rows = [message("user", "a"), message("assistant", "b", { sources: ["calendar", "sleep"] }), message("assistant", "c", { sources: ["calendar"] }), message("assistant", "d", { sources: ["constructor"] })];
    expect(historyForModel(rows, ["calendar"]).map((m) => m.text)).toEqual(["a", "c"]);
  });

  it("tells what was asked with buttons, unless the question is damaged", () => {
    const asked = (ask: object) => historyForModel([message("assistant", "Wybierz.", { details: { ask } })], [])[0].text;
    expect(asked({ title: "Co ma pierwszeństwo?", options: ["Fanaberia", "Po równo"] })).toBe("Wybierz.\n(Karta w aplikacji z pytaniem: Co ma pierwszeństwo? Odpowiedzi do kliknięcia: Fanaberia / Po równo)");
    expect(asked({ title: "Co?" })).toBe("Wybierz.");
  });

  it("drops unfinished answers, other roles and empty texts", () => {
    const rows = [...["pending", "stopped", "error"].map((status) => message("assistant", "x", { status })), message("system", "x"), message("tool", "x"), message("user", " \n"), message("assistant", "[[K1]]")];
    expect(historyForModel(rows, [])).toEqual([]);
  });

  it("returns only the newest 12 messages, not counting the dropped ones", () => {
    const rows = Array.from({ length: 30 }, (_, i) => [message("user", `${i}`), message("assistant", "x", { status: "error" })]).flat();
    expect(historyForModel(rows, []).map((m) => m.text)).toEqual(Array.from({ length: 12 }, (_, i) => `${i + 18}`));
  });

  it("stays fast for long stored texts", () => {
    const rows = Array.from({ length: 200 }, (_, i) => message("assistant", (i % 2 ? " " : "[[").repeat(20000 / (i % 2 ? 1 : 2)) + "a"));
    const start = performance.now();
    historyForModel(rows, []);
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe("withChanges", () => {
  const view = (o: Partial<ChangeView> = {}): ChangeView => ({
    id: "c", kind: "request", state: "applied", text: "„Fryzjer”: zamiast pt. 20.11 15:30 ustawiam jutro 12:00.", note: null, chosen: null, messageId: "m1", createdAt: "2026-11-17T15:00:00Z", appliedAt: null, canUndo: true, isExpired: false,
    card: { type: "change", modules: ["calendar"], title: "Blok przesunięty", openTitle: "Przesunąć blok?", rows: [["Fryzjer", "pt. 20.11 15:30", "jutro 12:00"]], link: { href: "/", label: "" } },
    ...o,
  });
  const told = (change: ChangeView, text = change.text) => withChanges([message("assistant", text, { id: "m1" })], [change], () => "17.11")[0].text;

  it("tells the present state of a card instead of the old sentence", () => {
    expect(told(view())).toBe("(Karta w aplikacji z dnia 17.11: Blok przesunięty Fryzjer z: pt. 20.11 15:30 na: jutro 12:00; zrobione)");
    expect(told(view({ state: "undone" }))).toMatch(/^\(.*Przesunąć blok\? .*; cofnięte\)$/);
    // The note can name a thing from a source that is not attached
    expect(told(view({ state: "failed", note: "Masz już „Randka”." }))).toMatch(/; nie udało się\)$/);
    for (const state of ["undone", "failed", "open", "declined"] as const) expect(told(view({ state }))).not.toMatch(/ustawiam|przesunięty|zrobione/);
  });

  it("keeps the reason of a proposal, and tells the options and the answer of a choice", () => {
    expect(told(view({ kind: "proposal", state: "open" }), "Będzie spokojniej.")).toMatch(/^Będzie spokojniej\.\n\(Karta .*czeka na decyzję, nic się jeszcze nie zmieniło\)$/);
    const option = (label: string) => ({ label, note: null, text: "", card: null });
    const card: ChangeView["card"] = { type: "choice", modules: ["calendar"], title: "Kiedy „Fryzjer”?", options: [option("16:00"), option("Zostaw")] };
    expect(told(view({ kind: "choice", state: "open", card }))).toContain("Kiedy „Fryzjer”? 16:00 / Zostaw; czeka");
    expect(told(view({ kind: "choice", state: "declined", card, chosen: 1 }))).toContain("Wybrane: Zostaw; odrzucone");
  });

  it("lists the kept items of a made plan at their picked times", () => {
    const item = (name: string) => ({ name, detail: "", slots: [{ date: "2026-11-23" as const, startMin: 360, durationMin: 60 }, { date: "2026-11-23" as const, startMin: 480, durationMin: 60 }] });
    const plan: ChangeView["plan"] = { card: { kind: "week", days: ["2026-11-23"], fixed: [0], items: [item("Makieta"), item("Spacer")] }, picks: { off: [1], swaps: { 0: 1 } } };
    expect(told(view({ plan }))).toContain("pon. 23.11 (2026-11-23) 8:00–9:00 Makieta; zrobione)");
    expect(told(view({ plan: { ...plan, picks: null }, state: "open" }))).toMatch(/6:00–7:00 Makieta; pon\. 23\.11.*Spacer; czeka/);
  });

  it("says that a card without a row changed nothing", () => {
    const row = message("assistant", "W piątek masz wolne.", { id: "m1", details: { change: { id: "c" } } });
    expect(withChanges([row], [], () => "")[0].text).toBe("(zmiana nie doszła do skutku)");
    expect(withChanges([{ ...row, details: {} }], [], () => "")[0].text).toBe("W piątek masz wolne.");
  });

  it("leaves other messages alone", () => {
    const rows = [message("user", "a", { id: "m1" }), message("assistant", "b", { id: "m2" })];
    expect(withChanges(rows, [view()], () => "")).toEqual(rows);
  });
});
