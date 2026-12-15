// Nazwy stron z linków (r. 23). Adres podaje użytkownik, a łączy się serwer, więc każde połączenie, także po przekierowaniu,
// idzie wyłącznie na publiczny adres IP sprawdzony po DNS. Bez ciasteczek i danych użytkownika.
import "server-only";

import { lookup as dnsLookup } from "node:dns/promises";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

import { linkHref, linkName } from "./page-model";

const LIMIT_MS = 4000;
const LIMIT_WSZYSTKICH_MS = 20_000;
// Tytuł i znaczniki og: stoją na początku; dalej nie szukamy
const LIMIT_BAJTOW = 128 * 1024;
const PRZEKIEROWANIA = 3;
const NARAZ = 5;

// Sieci prywatne, lokalne, zarezerwowane i dokumentacyjne (rejestry IANA); metadane chmury to 169.254.169.254
const zablokowane = new BlockList();
for (const [siec, maska] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) zablokowane.addSubnet(siec, maska, "ipv4");
// Z IPv6 publiczne jest tylko 2000::/3 (poza nim loopback, fc00::/7, fe80::/10, ff00::/8, ::ffff:0:0/96 i 64:ff9b::/96);
// w środku wypadają Teredo i inne specjalne, dokumentacja oraz 6to4, który może prowadzić na prywatny IPv4
const publiczne6 = new BlockList();
publiczne6.addSubnet("2000::", 3, "ipv6");
for (const [siec, maska] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as const) zablokowane.addSubnet(siec, maska, "ipv6");

export function isPublicAddress(ip: string): boolean {
  const wersja = isIP(ip);
  if (wersja === 4) return !zablokowane.check(ip, "ipv4");
  return wersja === 6 && publiczne6.check(ip, "ipv6") && !zablokowane.check(ip, "ipv6");
}

type Adres = { address: string; family: number };
// Publiczne adresy hosta; gdy choć jeden jest prywatny, host odpada cały
async function sprawdzoneAdresy(host: string): Promise<Adres[] | null> {
  const wersja = isIP(host);
  const adresy = wersja ? [{ address: host, family: wersja }] : await dnsLookup(host, { all: true });
  return adresy.length > 0 && adresy.every((a) => isPublicAddress(a.address)) ? adresy : null;
}

function odpowiedz(url: URL, adresy: Adres[], signal: AbortSignal): Promise<IncomingMessage> {
  // Gniazdo dostaje wyłącznie sprawdzony adres: drugie pytanie DNS mogłoby dać już inny
  const lookup: LookupFunction = (_host, opcje, gotowe) => (opcje.all ? gotowe(null, adresy) : gotowe(null, adresy[0].address, adresy[0].family));
  return new Promise((ok, blad) => {
    const zapytanie = (url.protocol === "https:" ? httpsRequest : httpRequest)(
      url,
      {
        agent: false,
        lookup,
        signal,
        headers: { "User-Agent": "Mozilla/5.0 (compatible; LinkPreview/1.0)", Accept: "text/html,application/xhtml+xml", "Accept-Encoding": "identity", "Accept-Language": "pl,en;q=0.8" },
      },
      ok,
    );
    zapytanie.on("error", blad);
    zapytanie.end();
  });
}

async function pobierzTytul(adres: string, signal: AbortSignal): Promise<string | null> {
  let url = new URL(adres);
  for (let i = 0; i <= PRZEKIEROWANIA; i++) {
    if (!/^https?:$/.test(url.protocol) || !["", "80", "443"].includes(url.port) || url.username || url.password) return null;
    const adresy = await sprawdzoneAdresy(url.hostname.replace(/^\[|\]$/g, ""));
    if (!adresy || signal.aborted) return null;
    const odp = await odpowiedz(url, adresy, signal);
    try {
      const { location, "content-type": typ = "", "content-encoding": kodowanie = "identity" } = odp.headers;
      if ([301, 302, 303, 307, 308].includes(odp.statusCode ?? 0) && location) {
        url = new URL(location, url);
        continue;
      }
      if (odp.statusCode !== 200 || !/^(text\/html|application\/xhtml\+xml)\s*(;|$)/i.test(typ) || kodowanie !== "identity") return null;
      const czesci: Buffer[] = [];
      let bajty = 0;
      for await (const czesc of odp as AsyncIterable<Buffer>) {
        czesci.push(czesc);
        bajty += czesc.length;
        if (bajty >= LIMIT_BAJTOW) break;
      }
      return readTitle(Buffer.concat(czesci), typ, url.pathname === "/");
    } finally {
      odp.destroy();
    }
  }
  return null;
}

// Tytuł z HTML: strona główna ma nazwę serwisu, podstrona swój tytuł. Najwyżej 120 znaków, null = nie ma.
export function readTitle(dane: Uint8Array, contentType: string, glowna: boolean): string | null {
  dane = dane.subarray(0, LIMIT_BAJTOW);
  const poczatek = new TextDecoder("latin1").decode(dane.subarray(0, 4096));
  const zestaw = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1] ?? /<meta[^>]{0,300}charset\s*=\s*["']?([\w-]+)/i.exec(poczatek)?.[1] ?? "utf-8";
  let html: string;
  try {
    html = new TextDecoder(zestaw).decode(dane);
  } catch {
    html = new TextDecoder().decode(dane);
  }
  const meta: Record<string, string> = {};
  for (const [znacznik] of html.matchAll(/<meta\s[^>]{1,2000}>/gi)) {
    const klucz = /\b(?:property|name)\s*=\s*["']?(og:site_name|og:title)\b/i.exec(znacznik)?.[1].toLowerCase();
    const tresc = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(znacznik);
    if (klucz && tresc) meta[klucz] ??= czysty(tresc[1] ?? tresc[2]);
  }
  const title = czysty(/<title[^>]{0,200}>([^<]{0,2000})/i.exec(html)?.[1] ?? "");
  const [serwis, strona] = [meta["og:site_name"], meta["og:title"]];
  return (glowna ? serwis || strona || title : strona || title || serwis) || null;
}

const ENCJE: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", middot: "·", bull: "•", laquo: "«", raquo: "»",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", bdquo: "„", copy: "©", reg: "®", trade: "™", oacute: "ó", Oacute: "Ó", eacute: "é", uuml: "ü", ouml: "ö", auml: "ä",
};
function czysty(tekst: string): string {
  const znak = (kod: number) => (kod > 0 && kod <= 0x10ffff ? String.fromCodePoint(kod) : "");
  const bez = tekst.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w{2,8}));/gi, (calosc, hex?: string, dzies?: string, nazwa?: string) =>
    nazwa ? (ENCJE[nazwa] ?? calosc) : znak(hex ? Number.parseInt(hex, 16) : Number(dzies)),
  );
  // Znaki sterujące i niewidoczne (w tym zmieniające kierunek tekstu) to odstęp
  return [...bez.replace(/[\p{Cc}\p{Cf}\p{Cs}\s]+/gu, " ").trim()].slice(0, 120).join("").trim();
}

// Nazwy w kolejności adresów; gdy strony nie da się odczytać, nazwą jest domena bez końcówki
export async function linkTitles(adresy: string[]): Promise<string[]> {
  const wynik = adresy.map(linkName);
  // Testy e2e nie łączą się z cudzymi stronami
  if (process.env.LINKS_DISABLED === "1") return wynik;
  const koniec = AbortSignal.timeout(LIMIT_WSZYSTKICH_MS);
  let nastepny = 0;
  const pracownik = async () => {
    for (let i = nastepny++; i < adresy.length && !koniec.aborted; i = nastepny++) {
      const href = linkHref(adresy[i]);
      if (!href) continue;
      const signal = AbortSignal.any([koniec, AbortSignal.timeout(LIMIT_MS)]);
      // Odpowiedzi DNS nie da się przerwać, więc limit czasu pilnuje też z zewnątrz
      const zaPozno = new Promise<null>((ok) => signal.addEventListener("abort", () => ok(null), { once: true }));
      const tytul = await Promise.race([pobierzTytul(href, signal).catch(() => null), zaPozno]);
      if (tytul) wynik[i] = tytul;
    }
  };
  await Promise.all(Array.from({ length: Math.min(NARAZ, adresy.length) }, pracownik));
  return wynik;
}
