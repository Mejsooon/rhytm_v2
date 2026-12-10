// Usuwa warianty telefonu z klas Tailwind: tokeny `max-[799px]:…` znikają, `min-[800px]:X` staje się `X`.
// Klasa bazowa, którą na webie przykrywał awansowany `min-[800px]:X` (ta sama grupa wg tailwind-merge,
// te same warianty albo dodatkowy węższy breakpoint), też znika — inaczej o wyniku decydowałaby kolejność w CSS.
// Użycie: node scripts/bez-telefonu-klasy.mjs [--check]
import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { twMerge } from "tailwind-merge";

// znak należący do tokenu klasy: nie biały znak, nie cudzysłów, nie backtick, nie ${…} szablonu
const ZNAK = "[^\\s\"'`${}]";
const RE_TOKEN = new RegExp(`(?<!${ZNAK})${ZNAK}+`, "g");
const TELEFON = "max-[799px]:";
const WEB = "min-[800px]:";
// Breakpointy, które na webie przegrywały z min-[800px] (max-* i węższe min-[…px] są w CSS przed nim), po awansie by wygrały
const WEZSZE = /^(max-\[\d+px\]|min-\[(\d{1,2}|[0-7]\d{2})px\])$/;

// Dzieli token na warianty i klasę bazową (dwukropki w nawiasach [] nie dzielą)
function rozbierz(token) {
  const czesci = [];
  let glebokosc = 0;
  let start = 0;
  for (let i = 0; i < token.length; i++) {
    const z = token[i];
    if (z === "[" || z === "(") glebokosc++;
    else if (z === "]" || z === ")") glebokosc--;
    else if (z === ":" && glebokosc === 0) {
      czesci.push(token.slice(start, i));
      start = i + 1;
    }
  }
  return { warianty: czesci, baza: token.slice(start) };
}

// Czy klasa `c` na webie przegrywała z awansowaną `p` (ta sama grupa i warianty, ewentualnie węższy breakpoint)
export function przykryta(c, p) {
  const wc = rozbierz(c);
  const wp = rozbierz(p);
  if (wc.warianty.filter((w) => !WEZSZE.test(w)).join(":") !== wp.warianty.join(":")) return false;
  if (wc.baza === wp.baza) return true;
  // tailwind-merge każe text-[…] zdjąć leading-*, ale w CSS leading-* i tak wygrywa z rozmiarem czcionki
  if (wc.baza.startsWith("leading-") && wp.baza.startsWith("text-")) return false;
  return !twMerge(`${wc.baza} ${wp.baza}`).split(" ").includes(wc.baza);
}

// Przekształca jeden napis klas (zawartość cudzysłowów); zwraca nowy napis i listę usuniętych klas bazowych
export function mapClasses(napis) {
  const tokeny = napis.match(RE_TOKEN) ?? [];
  const awansowane = tokeny.filter((t) => t.includes(WEB) && !t.includes(TELEFON)).map((t) => t.replace(WEB, ""));
  const przykryte = [];
  let wynik = napis.replace(RE_TOKEN, (t) => {
    if (t.includes(TELEFON)) return "\u0000";
    if (t.includes(WEB)) return t.replace(WEB, "");
    if (awansowane.some((p) => przykryta(t, p))) {
      przykryte.push(t);
      return "\u0000";
    }
    return t;
  });
  // usunięte tokeny razem z jednym odstępem; linia z samym usuniętym tokenem znika cała
  wynik = wynik
    .replace(/\n[ \t]*(?:\u0000[ \t]*)+(?=\r?\n)/g, "")
    .replace(/[ \t]+\u0000/g, "")
    .replace(/\u0000[ \t]*/g, "");
  return { napis: wynik, przykryte };
}

// Pusty napis po przekształceniu (sam znacznik); sprzątanie poniżej usuwa go razem z otoczeniem
const PUSTY = "(?:\"\u0001\"|'\u0001'|`\u0001`)";
const SPRZATANIE = [
  // atrybut klas: className="" (też titleClassName itp.)
  [new RegExp(`\\s+\\w*[cC]lassName=${PUSTY}`, "g"), ""],
  // argument w osobnej linii: "", warunek && "", warunek ? "" : ""
  [new RegExp(`\\r?\\n[ \\t]*(?:[^\\n"'\u0060]*?&&\\s*)?${PUSTY}\\s*,?(?=\\r?\\n)`, "g"), ""],
  [new RegExp(`\\r?\\n[ \\t]*[^\\n"'\u0060?]*\\?\\s*${PUSTY}\\s*:\\s*${PUSTY}\\s*,?(?=\\r?\\n)`, "g"), ""],
  // argument w linii: cn("a", x && "") / cn("", "a") / toHaveClass("a", "")
  [new RegExp(`,\\s*(?:[\\w.!?()]+\\s*&&\\s*)?${PUSTY}`, "g"), ""],
  [new RegExp(`\\(${PUSTY}\\s*,\\s*`, "g"), "("],
  // warunek ? "" : "" w linii
  [new RegExp(`\\s*[\\w.!]+\\s*\\?\\s*${PUSTY}\\s*:\\s*${PUSTY}`, "g"), ""],
];

// Usuwa z testów całe asercje o samych klasach telefonu: expect(…).toHaveClass("") / .toContain("")
function bezPustychAsercji(src) {
  const linie = src.split("\n");
  const wynik = [];
  for (const l of linie) {
    if (new RegExp(`\\.(?:not\\.)?(?:toHaveClass|toContain)\\(${PUSTY}\\);\\r?$`).test(l)) {
      let j = wynik.length;
      if (!/^\s*expect\(/.test(l)) {
        while (j > 0 && !/^\s*expect\(/.test(wynik[j - 1])) j--;
        j--;
      }
      if (j >= 0) {
        wynik.length = j;
        continue;
      }
    }
    wynik.push(l);
  }
  return wynik.join("\n");
}

// Przekształca cały plik: każdy fragment między cudzysłowami z tokenem telefonu/webu osobno.
// Zwraca też liczbę pustych napisów, których sprzątanie nie objęło (do ręcznego przeglądu).
export function mapSource(src) {
  const przykryte = [];
  // apostrofy w wartościach arbitralnych (content-['']) chowamy, żeby nie dzieliły napisu
  let nowe = src.replace(/-\['([^'\]]*)'\]/g, "-[\u0002$1\u0002]");
  nowe = nowe.replace(/(["'`])([^"'`]*?(?:max-\[799px\]|min-\[800px\]):[^"'`]*)(?=["'`])/g, (_, q, tresc) => {
    const r = mapClasses(tresc);
    przykryte.push(...r.przykryte);
    return q + (r.napis.trim() === "" ? "\u0001" : r.napis);
  });
  for (const [re, na] of SPRZATANIE) nowe = nowe.replace(re, na);
  nowe = bezPustychAsercji(nowe);
  // asercja, której wszystkie argumenty (w osobnych liniach) zniknęły: expect(x).toHaveClass(\n)
  nowe = nowe.replace(/\r?\n[ \t]*expect\([^;]*?\)\.(?:not\.)?toHaveClass\(\s*\);/g, "");
  const puste = (nowe.match(new RegExp(PUSTY, "g")) ?? []).length;
  return { src: nowe.replaceAll("\u0001", "").replaceAll("\u0002", "'"), przykryte, puste };
}

function pliki(dir, wynik = []) {
  for (const nazwa of readdirSync(dir)) {
    const sciezka = join(dir, nazwa);
    if (statSync(sciezka).isDirectory()) pliki(sciezka, wynik);
    else if (/\.(ts|tsx)$/.test(nazwa)) wynik.push(sciezka);
  }
  return wynik;
}

// CLI
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const sprawdz = process.argv.includes("--check");
  const korzen = join(fileURLToPath(import.meta.url), "..", "..", "src");
  let zmienione = 0;
  for (const plik of pliki(korzen)) {
    const zrodlo = readFileSync(plik, "utf8");
    const { src, przykryte, puste } = mapSource(zrodlo);
    if (src === zrodlo) continue;
    zmienione++;
    for (const k of przykryte) console.log(`${plik}: przykryta ${k}`);
    if (puste) console.log(`${plik}: puste napisy do przejrzenia: ${puste}`);
    if (!sprawdz) writeFileSync(plik, src);
  }
  console.log(`${sprawdz ? "Do zmiany" : "Zmienione"} pliki: ${zmienione}`);
  if (sprawdz && zmienione) process.exit(1);
}
