// Generuje ikony PWA (PNG) z logo rhytm: siatka 3×3 kwadratów, jak w src/components/brand/rhytm-logo.tsx.
// Uruchom: node scripts/make-icons.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const KATALOG_WYJSCIOWY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/icons");

const CIEMNY = "#171717";
const AKCENT = "#15803d";

// Te same wartości co w komponencie RhytmLogo (viewBox 0 0 48 48)
const KWADRATY = [
  { x: 4, y: 4, opacity: 1 },
  { x: 18, y: 4, opacity: 0.55 },
  { x: 32, y: 4, opacity: 0.25 },
  { x: 4, y: 18, opacity: 0.55 },
  { x: 18, y: 18, opacity: 0.25 },
  { x: 32, y: 18, opacity: 1, accent: true },
  { x: 4, y: 32, opacity: 0.25 },
  { x: 18, y: 32, opacity: 1 },
  { x: 32, y: 32, opacity: 0.55 },
];

// Zwraca SVG o rozmiarze `rozmiar` px: biały tło i logo wycentrowane, zajmujące `udzial` szerokości
function svgIkony(rozmiar, udzial) {
  const logo = rozmiar * udzial;
  const przesuniecie = (rozmiar - logo) / 2;
  const kwadraty = KWADRATY.map(
    (k) =>
      `<rect x="${k.x}" y="${k.y}" width="11" height="11" rx="3" fill="${k.accent ? AKCENT : CIEMNY}" opacity="${k.opacity}"/>`,
  ).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${rozmiar}" height="${rozmiar}" viewBox="0 0 ${rozmiar} ${rozmiar}">
  <rect width="${rozmiar}" height="${rozmiar}" fill="#ffffff"/>
  <svg x="${przesuniecie}" y="${przesuniecie}" width="${logo}" height="${logo}" viewBox="0 0 48 48">${kwadraty}</svg>
</svg>`;
}

// Lista plików: zwykłe ikony logo na 75% płótna, maskable na 60% (20% marginesu z każdej strony)
const PLIKI = [
  { nazwa: "icon-192.png", rozmiar: 192, udzial: 0.75 },
  { nazwa: "icon-512.png", rozmiar: 512, udzial: 0.75 },
  { nazwa: "maskable-512.png", rozmiar: 512, udzial: 0.6 },
  { nazwa: "apple-touch-icon.png", rozmiar: 180, udzial: 0.75 },
];

mkdirSync(KATALOG_WYJSCIOWY, { recursive: true });

for (const { nazwa, rozmiar, udzial } of PLIKI) {
  const svg = svgIkony(rozmiar, udzial);
  await sharp(Buffer.from(svg)).png().toFile(path.join(KATALOG_WYJSCIOWY, nazwa));
  console.log(`Zapisano ${nazwa} (${rozmiar}px)`);
}

// Ikonka karty przeglądarki: kolorowa siatka na 7/8 pola (1 px luzu przy 16 px), bez tła, jak na stronie rhytm.
// Ciemny pasek ma własne kolory, bo ciemnozielone pola by na nim zniknęły.
const KARTA = {
  jasna: ["#B9CFC1", "#B9CFC1", "#F3A06F", "#B9CFC1", "#1D3527", "#3F7350", "#1D3527", "#3F7350", "#86CFA0"],
  ciemna: ["#5A5A63", "#5A5A63", "#F3A06F", "#5A5A63", "#FAFAF8", "#86CFA0", "#FAFAF8", "#86CFA0", "#BFE6CB"],
};

function pngKarty(kolory, rozmiar) {
  const pola = kolory
    .map((kolor, i) => `<rect x="${(i % 3) * 180}" y="${Math.floor(i / 3) * 180}" width="152" height="152" rx="40" fill="${kolor}"/>`)
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${rozmiar}" height="${rozmiar}" viewBox="-36.57 -36.57 585.14 585.14">${pola}</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

for (const [motyw, kolory] of Object.entries(KARTA)) {
  writeFileSync(path.join(KATALOG_WYJSCIOWY, `karta-${motyw}.png`), await pngKarty(kolory, 192));
  console.log(`Zapisano karta-${motyw}.png (192px)`);
}

// favicon.ico dla narzędzi, które pytają wprost o ten adres: nagłówek, wpis 16 B na obraz i pliki PNG
const obrazy = await Promise.all([16, 32, 48].map(async (bok) => ({ bok, png: await pngKarty(KARTA.jasna, bok) })));
const naglowek = Buffer.alloc(6 + 16 * obrazy.length);
naglowek.writeUInt16LE(1, 2);
naglowek.writeUInt16LE(obrazy.length, 4);
let poczatek = naglowek.length;
obrazy.forEach(({ bok, png }, i) => {
  const wpis = 6 + 16 * i;
  naglowek.writeUInt8(bok, wpis);
  naglowek.writeUInt8(bok, wpis + 1);
  naglowek.writeUInt16LE(1, wpis + 4);
  naglowek.writeUInt16LE(32, wpis + 6);
  naglowek.writeUInt32LE(png.length, wpis + 8);
  naglowek.writeUInt32LE(poczatek, wpis + 12);
  poczatek += png.length;
});
writeFileSync(path.join(KATALOG_WYJSCIOWY, "../favicon.ico"), Buffer.concat([naglowek, ...obrazy.map((o) => o.png)]));
console.log("Zapisano favicon.ico (16, 32, 48px)");
