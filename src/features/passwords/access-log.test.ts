import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { accessTime, clearAccessLog, logAccess, readAccessLog } from "./access-log";

let memory: Map<string, string>;
beforeEach(() => {
  memory = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => void memory.set(k, v),
    removeItem: (k: string) => void memory.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("access history", () => {
  it("saves only the id, kind and time; newest first, up to 5", () => {
    for (let at = 1; at <= 6; at++) logAccess("u", "w", at === 6 ? "changed" : "copied", at);
    expect(readAccessLog("u", "w")).toEqual([{ kind: "changed", at: 6 }, ...[5, 4, 3, 2].map((at) => ({ kind: "copied", at }))]);
    expect(JSON.parse(memory.get("rhytm-vault-log:u")!)).toEqual({ w: [["changed", 6], ["copied", 5], ["copied", 4], ["copied", 3], ["copied", 2]] });
  });

  it("keeps 200 events in total, the oldest are dropped", () => {
    for (let i = 0; i < 205; i++) logAccess("u", `w${i}`, "revealed", i);
    expect(Object.values(JSON.parse(memory.get("rhytm-vault-log:u")!)).flat()).toHaveLength(200);
    expect([4, 5, 204].map((i) => readAccessLog("u", `w${i}`).length)).toEqual([0, 1, 1]);
  });

  it("accounts are separate, and clearing affects one", () => {
    logAccess("u1", "w", "copied", 1);
    logAccess("u2", "w", "revealed", 2);
    clearAccessLog("u1");
    expect(readAccessLog("u1", "w")).toEqual([]);
    expect(readAccessLog("u2", "w")).toEqual([{ kind: "revealed", at: 2 }]);
  });

  it.each(["{", "null", "[]", '"x"', '{"w":5}', '{"w":[null,["hasło",1],["copied","x"]]}'])("damaged record %s: empty, and a new event is saved", (stored) => {
    memory.set("rhytm-vault-log:u", stored);
    expect(readAccessLog("u", "w")).toEqual([]);
    logAccess("u", "w", "copied", 1);
    expect(readAccessLog("u", "w")).toEqual([{ kind: "copied", at: 1 }]);
  });

  it("a forged \"__proto__\" entry breaks nothing", () => {
    memory.set("rhytm-vault-log:u", '{"__proto__":[["copied",1]]}');
    logAccess("u", "w", "revealed", 2);
    expect(readAccessLog("u", "w")).toEqual([{ kind: "revealed", at: 2 }]);
    expect(readAccessLog("u", "toString")).toEqual([]);
  });

  it("throwing browser storage causes no error", () => {
    const throwing = () => {
      throw new Error("SecurityError");
    };
    vi.stubGlobal("localStorage", { getItem: throwing, setItem: throwing, removeItem: throwing });
    logAccess("u", "w", "copied");
    clearAccessLog("u");
    expect(readAccessLog("u", "w")).toEqual([]);
  });
});

it("accessTime counts the day in the profile's time zone", () => {
  const time = (at: string) => accessTime(Date.parse(at), Date.parse("2026-11-17T21:00:00Z"), "Europe/Warsaw");
  expect(time("2026-11-17T20:32:00Z")).toBe("dziś, 21:32");
  expect(time("2026-11-16T23:05:00Z")).toBe("dziś, 00:05");
  expect(time("2026-11-16T17:05:00Z")).toBe("wczoraj, 18:05");
  expect(time("2026-11-14T08:41:00Z")).toBe("14.11, 09:41");
});
