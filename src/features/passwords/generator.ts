// Generator haseł: losowość z WebCrypto, alfabety z makiety (bez znaków łatwych do pomylenia: l, I, O, 0, 1).
export type GeneratorOptions = { length: number; upper: boolean; digits: boolean; symbols: boolean };

// Liczba 0…n-1 (n ≤ 256) bez przewagi początkowych: bajty spoza pełnej wielokrotności n losujemy od nowa
function randomBelow(n: number): number {
  const bajt = new Uint8Array(1);
  do crypto.getRandomValues(bajt);
  while (bajt[0] >= 256 - (256 % n));
  return bajt[0] % n;
}

// Długość 8–32; co najmniej jeden znak z każdego włączonego zestawu
export function generatePassword(o: GeneratorOptions): string {
  const zestawy = [
    "abcdefghijkmnopqrstuvwxyz",
    ...(o.upper ? ["ABCDEFGHJKLMNPQRSTUVWXYZ"] : []),
    ...(o.digits ? ["23456789"] : []),
    ...(o.symbols ? ["!#%&*+-_?"] : []),
  ];
  const alfabet = zestawy.join("");
  const znaki = Array.from({ length: o.length }, (_, i) => {
    const z = zestawy[i] ?? alfabet;
    return z[randomBelow(z.length)];
  });
  // Tasowanie Fishera-Yatesa, żeby obowiązkowe znaki nie stały na początku
  for (let i = znaki.length - 1; i > 0; i--) {
    const j = randomBelow(i + 1);
    [znaki[i], znaki[j]] = [znaki[j], znaki[i]];
  }
  return znaki.join("");
}
