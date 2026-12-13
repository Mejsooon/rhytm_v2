import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { accessTime, clearAccessLog, logAccess, readAccessLog } from "./access-log";

let pamiec: Map<string, string>;
beforeEach(() => {
  pamiec = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => pamiec.get(k) ?? null,
    setItem: (k: string, v: string) => void pamiec.set(k, v),
    removeItem: (k: string) => void pamiec.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("historia dostępu", () => {
  it("zapisuje tylko id, rodzaj i godzinę; najnowsze pierwsze, do 5", () => {
    for (let at = 1; at <= 6; at++) logAccess("u", "w", at === 6 ? "changed" : "copied", at);
    expect(readAccessLog("u", "w")).toEqual([{ kind: "changed", at: 6 }, ...[5, 4, 3, 2].map((at) => ({ kind: "copied", at }))]);
    expect(JSON.parse(pamiec.get("rhytm-vault-log:u")!)).toEqual({ w: [["changed", 6], ["copied", 5], ["copied", 4], ["copied", 3], ["copied", 2]] });
  });

  it("trzyma 200 zdarzeń łącznie, odpadają najstarsze", () => {
    for (let i = 0; i < 205; i++) logAccess("u", `w${i}`, "revealed", i);
    expect(Object.values(JSON.parse(pamiec.get("rhytm-vault-log:u")!)).flat()).toHaveLength(200);
    expect([4, 5, 204].map((i) => readAccessLog("u", `w${i}`).length)).toEqual([0, 1, 1]);
  });

  it("konta są osobno, a czyszczenie dotyczy jednego", () => {
    logAccess("u1", "w", "copied", 1);
    logAccess("u2", "w", "revealed", 2);
    clearAccessLog("u1");
    expect(readAccessLog("u1", "w")).toEqual([]);
    expect(readAccessLog("u2", "w")).toEqual([{ kind: "revealed", at: 2 }]);
  });

  it.each(["{", "null", "[]", '"x"', '{"w":5}', '{"w":[null,["hasło",1],["copied","x"]]}'])("uszkodzony zapis %s: pusto, a nowe zdarzenie się zapisuje", (zapis) => {
    pamiec.set("rhytm-vault-log:u", zapis);
    expect(readAccessLog("u", "w")).toEqual([]);
    logAccess("u", "w", "copied", 1);
    expect(readAccessLog("u", "w")).toEqual([{ kind: "copied", at: 1 }]);
  });

  it("podrobiony wpis „__proto__” niczego nie psuje", () => {
    pamiec.set("rhytm-vault-log:u", '{"__proto__":[["copied",1]]}');
    logAccess("u", "w", "revealed", 2);
    expect(readAccessLog("u", "w")).toEqual([{ kind: "revealed", at: 2 }]);
    expect(readAccessLog("u", "toString")).toEqual([]);
  });

  it("rzucająca pamięć przeglądarki nie daje błędu", () => {
    const rzuca = () => {
      throw new Error("SecurityError");
    };
    vi.stubGlobal("localStorage", { getItem: rzuca, setItem: rzuca, removeItem: rzuca });
    logAccess("u", "w", "copied");
    clearAccessLog("u");
    expect(readAccessLog("u", "w")).toEqual([]);
  });
});

it("accessTime liczy dzień w strefie z profilu", () => {
  const czas = (at: string) => accessTime(Date.parse(at), Date.parse("2026-11-17T21:00:00Z"), "Europe/Warsaw");
  expect(czas("2026-11-17T20:32:00Z")).toBe("dziś, 21:32");
  expect(czas("2026-11-16T23:05:00Z")).toBe("dziś, 00:05");
  expect(czas("2026-11-16T17:05:00Z")).toBe("wczoraj, 18:05");
  expect(czas("2026-11-14T08:41:00Z")).toBe("14.11, 09:41");
});
