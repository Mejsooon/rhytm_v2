import { afterEach, expect, it, vi } from "vitest";

import { generatePassword } from "./generator";

// Successive "random" bytes, and after them only zeros
const stubBytes = (bytes: number[]) =>
  vi.spyOn(crypto, "getRandomValues").mockImplementation((t) => {
    (t as Uint8Array)[0] = bytes.shift() ?? 0;
    return t;
  });
afterEach(() => vi.restoreAllMocks());

it("2000 passwords of 8 characters: every chosen set and only characters from the alphabet", () => {
  const firstChars = new Set<string>();
  for (let i = 0; i < 2000; i++) {
    const password = generatePassword({ length: 8, upper: true, digits: true, symbols: true });
    expect(password).toMatch(/^[a-km-zA-HJ-NP-Z2-9!#%&*+\-_?]{8}$/);
    for (const set of [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/]) expect(password).toMatch(set);
    firstChars.add(password[0]);
  }
  // A digit and an upper case letter also happen at the start
  expect([...firstChars].some((char) => /\d/.test(char)) && [...firstChars].some((char) => /[A-Z]/.test(char))).toBe(true);
});

it("without options only lower case letters, of the given length", () => {
  expect(generatePassword({ length: 32, upper: false, digits: false, symbols: false })).toMatch(/^[a-km-z]{32}$/);
});

it("rejects bytes that would favor the start of the alphabet", () => {
  // 256 % 25 = 6, so bytes 250–255 must be drawn again
  stubBytes([255, 250, 24]);
  expect(generatePassword({ length: 8, upper: false, digits: false, symbols: false })).toBe("zaaaaaaa");
});

it("a password without one of the sets is drawn again as a whole", () => {
  // The alphabet: 25 lower case letters and digits from 25 on. The first eight bytes are all "a", without a digit
  stubBytes([0, 0, 0, 0, 0, 0, 0, 0, 1, 25]);
  expect(generatePassword({ length: 8, upper: false, digits: true, symbols: false })).toBe("b2aaaaaa");
});
