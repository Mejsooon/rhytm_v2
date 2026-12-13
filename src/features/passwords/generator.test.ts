import { expect, it, vi } from "vitest";

import { generatePassword } from "./generator";

it("2000 haseł po 8 znaków: każdy włączony zestaw i tylko znaki z alfabetu", () => {
  const pierwsze = new Set<string>();
  for (let i = 0; i < 2000; i++) {
    const h = generatePassword({ length: 8, upper: true, digits: true, symbols: true });
    expect(h).toMatch(/^[a-km-zA-HJ-NP-Z2-9!#%&*+\-_?]{8}$/);
    for (const zestaw of [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/]) expect(h).toMatch(zestaw);
    pierwsze.add(h[0]);
  }
  // Obowiązkowe znaki nie stoją zawsze na tych samych miejscach
  expect([...pierwsze].some((z) => /\d/.test(z)) && [...pierwsze].some((z) => /[A-Z]/.test(z))).toBe(true);
});

it("bez opcji same małe litery, zadana długość", () => {
  expect(generatePassword({ length: 32, upper: false, digits: false, symbols: false })).toMatch(/^[a-km-z]{32}$/);
});

it("odrzuca bajty, które dałyby przewagę początkowi alfabetu", () => {
  // 256 % 25 = 6, więc bajty 250–255 trzeba losować od nowa
  const bajty = [255, 250, 24];
  const los = vi.spyOn(crypto, "getRandomValues").mockImplementation((t) => {
    (t as Uint8Array)[0] = bajty.shift() ?? 0;
    return t;
  });
  const h = generatePassword({ length: 8, upper: false, digits: false, symbols: false });
  los.mockRestore();
  expect([...h].sort().join("")).toBe("aaaaaaaz");
});
