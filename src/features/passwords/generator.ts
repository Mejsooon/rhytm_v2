// Generator haseł: losowość z WebCrypto, alfabety z makiety (bez znaków łatwych do pomylenia: l, I, O, 0, 1).
export type GeneratorOptions = { length: number; upper: boolean; digits: boolean; symbols: boolean };

// Liczba 0…n-1 (n ≤ 256) bez przewagi początkowych: bajty spoza pełnej wielokrotności n losujemy od nowa
function randomBelow(n: number): number {
  const bajt = new Uint8Array(1);
  do crypto.getRandomValues(bajt);
  while (bajt[0] >= 256 - (256 % n));
  return bajt[0] % n;
}

// Długość 8–32. Każdy znak z całego alfabetu, a hasło bez któregoś włączonego zestawu losujemy od nowa:
// wymuszone miejsca dawałyby przewagę cyfrom i symbolom.
export function generatePassword(o: GeneratorOptions): string {
  const zestawy = [
    "abcdefghijkmnopqrstuvwxyz",
    ...(o.upper ? ["ABCDEFGHJKLMNPQRSTUVWXYZ"] : []),
    ...(o.digits ? ["23456789"] : []),
    ...(o.symbols ? ["!#%&*+-_?"] : []),
  ];
  const alfabet = zestawy.join("");
  let znaki: string[];
  do znaki = Array.from({ length: o.length }, () => alfabet[randomBelow(alfabet.length)]);
  while (!zestawy.every((z) => znaki.some((c) => z.includes(c))));
  return znaki.join("");
}
