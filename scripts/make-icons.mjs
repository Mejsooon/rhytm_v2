// Generuje ikony PWA i karty (PNG, ICO) z logo rhytm „Ty w siatce”, jak w src/components/brand/rhytm-logo.tsx.
// Uruchom: node scripts/make-icons.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const KATALOG_WYJSCIOWY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/icons");

// Te same wartości co w komponencie RhytmLogo (pole 48 × 48)
const POLA = [
  [0, 0, "#B7D0BF"],
  [17.5, 0, "#B7D0BF"],
  [35, 0, "#F3A06F"],
  [0, 17.5, "#B7D0BF"],
  [35, 17.5, "#3F7350"],
  [0, 35, "#B7D0BF"],
  [17.5, 35, "#3F7350"],
  [35, 35, "#86CFA0"],
];
const GLOWA =
  "M31.956 23.164C32.782 31.022 32.694 31.13 24.836 31.956C16.978 32.782 16.87 32.694 16.044 24.836C15.218 16.978 15.306 16.87 23.164 16.044C31.022 15.218 31.13 15.306 31.956 23.164Z";
const OCZY =
  "M23.987 23.878C24.151 25.432 23.516 26.773 22.569 26.873C21.623 26.972 20.723 25.793 20.56 24.238C20.396 22.683 21.031 21.342 21.978 21.242C22.924 21.143 23.824 22.323 23.987 23.878ZM29.25 23.324C29.414 24.879 28.779 26.22 27.833 26.32C26.886 26.419 25.987 25.239 25.823 23.685C25.66 22.13 26.294 20.789 27.241 20.689C28.187 20.59 29.087 21.77 29.25 23.324Z";

const glowa = (kolor, oczy) => `<path d="${GLOWA}" fill="${kolor}"/><path d="${OCZY}" fill="${oczy}"/>`;

// Zwraca SVG o rozmiarze `rozmiar` px: białe tło i logo wycentrowane, zajmujące `udzial` szerokości
function svgIkony(rozmiar, udzial) {
  const logo = rozmiar * udzial;
  const przesuniecie = (rozmiar - logo) / 2;
  const pola = POLA.map(([x, y, kolor]) => `<rect x="${x}" y="${y}" width="13" height="13" rx="3.6" fill="${kolor}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${rozmiar}" height="${rozmiar}" viewBox="0 0 ${rozmiar} ${rozmiar}">
  <rect width="${rozmiar}" height="${rozmiar}" fill="#ffffff"/>
  <svg x="${przesuniecie}" y="${przesuniecie}" width="${logo}" height="${logo}" viewBox="0 0 48 48">${pola}${glowa("#1D3527", "#FAFAF8")}</svg>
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

// Ikonka karty przeglądarki: sama głowa, bo w siatce przy 16 px oczy są nieczytelne; bez tła.
// Rysunek na siatce 16 × 16: głowa prosto, oczy na środku. Głowa z logo (przechylona, oczy bliżej
// prawego boku) zostawiała przy 16 px ciemny pasek z prawej i rozmyte krawędzie.
// Na ciemnym pasku głowa jest jasna, bo ciemnozielona by na nim zniknęła.
const KARTA = {
  jasna: ["#1D3527", "#FAFAF8"],
  ciemna: ["#FAFAF8", "#1D3527"],
};

function pngKarty([kolor, oczy], rozmiar) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${rozmiar}" height="${rozmiar}" viewBox="0 0 16 16">
  <rect x="1" y="1" width="14" height="14" rx="4" fill="${kolor}"/>
  <rect x="4" y="5" width="3" height="5" rx="1.5" fill="${oczy}"/>
  <rect x="9" y="5" width="3" height="5" rx="1.5" fill="${oczy}"/>
</svg>`;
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
