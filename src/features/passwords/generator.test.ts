import { afterEach, expect, it, vi } from "vitest";

import { generatePassword } from "./generator";

// Kolejne „losowe” bajty, a po nich same zera
const podstawBajty = (bajty: number[]) =>
  vi.spyOn(crypto, "getRandomValues").mockImplementation((t) => {
    (t as Uint8Array)[0] = bajty.shift() ?? 0;
    return t;
  });
afterEach(() => vi.restoreAllMocks());

it("2000 haseł po 8 znaków: każdy włączony zestaw i tylko znaki z alfabetu", () => {
  const pierwsze = new Set<string>();
  for (let i = 0; i < 2000; i++) {
    const h = generatePassword({ length: 8, upper: true, digits: true, symbols: true });
    expect(h).toMatch(/^[a-km-zA-HJ-NP-Z2-9!#%&*+\-_?]{8}$/);
    for (const zestaw of [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/]) expect(h).toMatch(zestaw);
    pierwsze.add(h[0]);
  }
  // Cyfra i wielka litera bywają też na początku
  expect([...pierwsze].some((z) => /\d/.test(z)) && [...pierwsze].some((z) => /[A-Z]/.test(z))).toBe(true);
});

it("bez opcji same małe litery, zadana długość", () => {
  expect(generatePassword({ length: 32, upper: false, digits: false, symbols: false })).toMatch(/^[a-km-z]{32}$/);
});

it("odrzuca bajty, które dałyby przewagę początkowi alfabetu", () => {
  // 256 % 25 = 6, więc bajty 250–255 trzeba losować od nowa
  podstawBajty([255, 250, 24]);
  expect(generatePassword({ length: 8, upper: false, digits: false, symbols: false })).toBe("zaaaaaaa");
});

it("hasło bez któregoś zestawu losuje od nowa w całości", () => {
  // Alfabet: 25 małych liter i cyfry od 25. Pierwsze osiem bajtów to same „a”, bez cyfry
  podstawBajty([0, 0, 0, 0, 0, 0, 0, 0, 1, 25]);
  expect(generatePassword({ length: 8, upper: false, digits: true, symbols: false })).toBe("b2aaaaaa");
});
