import { describe, expect, it } from "vitest";

import { historyForModel, type StoredMessage } from "./history";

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
