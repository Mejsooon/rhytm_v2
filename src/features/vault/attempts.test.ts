import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { addFailure, clearAttempts, LOCK_MS, MAX_TRIES, readAttempts } from "./attempts";

const TERAZ = 1_800_000_000_000;
const PELNE = { left: MAX_TRIES, until: null };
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

const bledy = (userId: string, ile: number, now = TERAZ) => {
  for (let i = 0; i < ile; i++) addFailure(userId, now);
};

describe("licznik prób", () => {
  it("5 błędów blokuje na 5 minut, potem znów 5 prób", () => {
    expect(readAttempts("u", TERAZ)).toEqual(PELNE);
    expect([1, 2, 3, 4].map(() => addFailure("u", TERAZ).left)).toEqual([4, 3, 2, 1]);
    expect(addFailure("u", TERAZ)).toEqual({ left: 0, until: TERAZ + LOCK_MS });
    expect(readAttempts("u", TERAZ + LOCK_MS - 1)).toEqual({ left: 0, until: TERAZ + LOCK_MS });
    expect(readAttempts("u", TERAZ + LOCK_MS)).toEqual(PELNE);
    expect(addFailure("u", TERAZ + LOCK_MS)).toEqual({ left: 4, until: null });
  });

  it("błąd w trakcie blokady (próba z innej karty) jej nie przedłuża", () => {
    bledy("u", 5);
    expect(addFailure("u", TERAZ + 60_000)).toEqual({ left: 0, until: TERAZ + LOCK_MS });
  });

  it("konta liczą się osobno, zerowanie dotyczy jednego", () => {
    bledy("u1", 5);
    bledy("u2", 2);
    clearAttempts("u1");
    expect(readAttempts("u1", TERAZ)).toEqual(PELNE);
    expect(readAttempts("u2", TERAZ)).toEqual({ left: 3, until: null });
  });

  it("druga karta widzi błędy pierwszej i liczy dalej", async () => {
    bledy("u", 3);
    vi.resetModules();
    const druga = await import("./attempts");
    expect(druga.readAttempts("u", TERAZ)).toEqual({ left: 2, until: null });
    druga.addFailure("u", TERAZ);
    expect(readAttempts("u", TERAZ)).toEqual({ left: 1, until: null });
  });

  it("zegar cofnięty o dzień: blokada trwa najwyżej 5 minut od teraz", () => {
    bledy("u", 5);
    const wczoraj = TERAZ - 86_400_000;
    expect(readAttempts("u", wczoraj)).toEqual({ left: 0, until: wczoraj + LOCK_MS });
    // Kolejne odczyty nie przesuwają końca
    expect(readAttempts("u", wczoraj + 60_000)).toEqual({ left: 0, until: wczoraj + LOCK_MS });
    expect(readAttempts("u", wczoraj + LOCK_MS)).toEqual(PELNE);
  });

  it("miniona blokada nie wraca po cofnięciu zegara", () => {
    bledy("u", 5);
    expect(readAttempts("u", TERAZ + LOCK_MS)).toEqual(PELNE);
    expect(readAttempts("u", TERAZ)).toEqual(PELNE);
  });

  it.each(["{", "null", "[]", '"x"', '{"left":0,"until":null}', '{"left":-3,"until":null}', '{"left":99,"until":null}', '{"left":0,"until":"x"}'])(
    "uszkodzony zapis %s znaczy pełną liczbę prób, nie wieczną blokadę",
    (zapis) => {
      pamiec.set("rhytm-vault-tries:u", zapis);
      expect(readAttempts("u", TERAZ)).toEqual(PELNE);
    },
  );

  it("rzucające localStorage: licznik w pamięci karty", () => {
    const rzuca = () => {
      throw new Error("SecurityError");
    };
    vi.stubGlobal("localStorage", { getItem: rzuca, setItem: rzuca, removeItem: rzuca });
    bledy("m", 4);
    expect(readAttempts("m", TERAZ)).toEqual({ left: 1, until: null });
    bledy("m", 1);
    expect(readAttempts("m", TERAZ)).toEqual({ left: 0, until: TERAZ + LOCK_MS });
    clearAttempts("m");
    expect(readAttempts("m", TERAZ)).toEqual(PELNE);
  });

  it("pełna pamięć przeglądarki (zapis rzuca, odczyt działa): próby nadal się liczą", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {},
    });
    bledy("q", 5);
    expect(readAttempts("q", TERAZ)).toEqual({ left: 0, until: TERAZ + LOCK_MS });
    clearAttempts("q");
  });
});
