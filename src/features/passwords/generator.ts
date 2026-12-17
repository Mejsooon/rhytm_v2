// Password generator: randomness from WebCrypto, alphabets without characters that are easy to confuse (l, I, O, 0, 1).
export type GeneratorOptions = { length: number; upper: boolean; digits: boolean; symbols: boolean };

// A number 0…n-1 (n ≤ 256) that does not favor the first ones: bytes beyond the last full multiple of n are drawn again
function randomBelow(n: number): number {
  const byte = new Uint8Array(1);
  do crypto.getRandomValues(byte);
  while (byte[0] >= 256 - (256 % n));
  return byte[0] % n;
}

// Length 8–32. Every character comes from the whole alphabet, and a password without one of the chosen sets is drawn
// again: forced places would favor digits and symbols.
export function generatePassword(o: GeneratorOptions): string {
  const sets = [
    "abcdefghijkmnopqrstuvwxyz",
    ...(o.upper ? ["ABCDEFGHJKLMNPQRSTUVWXYZ"] : []),
    ...(o.digits ? ["23456789"] : []),
    ...(o.symbols ? ["!#%&*+-_?"] : []),
  ];
  const alphabet = sets.join("");
  let chars: string[];
  do chars = Array.from({ length: o.length }, () => alphabet[randomBelow(alphabet.length)]);
  while (!sets.every((set) => chars.some((c) => set.includes(c))));
  return chars.join("");
}
