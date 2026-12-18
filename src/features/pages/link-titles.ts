// Page names from links. The user gives the address and the server connects, so every connection, also after a
// redirect, goes only to a public IP address checked after DNS. No cookies or user data.
import "server-only";

import { lookup as dnsLookup } from "node:dns/promises";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

import { linkHref, linkName } from "./page-model";

const LIMIT_MS = 4000;
const TOTAL_TIMEOUT_MS = 20_000;
// The title and og: tags are at the start; nothing is searched further on
const MAX_BYTES = 128 * 1024;
const MAX_REDIRECTS = 3;
const CONCURRENCY = 5;

// Private, local, reserved and documentation networks (IANA registries); cloud metadata is 169.254.169.254
const blocked = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(network, prefix, "ipv4");
// Of IPv6 only 2000::/3 is public (outside it: loopback, fc00::/7, fe80::/10, ff00::/8, ::ffff:0:0/96 and
// 64:ff9b::/96); inside it, Teredo and other special ranges, documentation and 6to4, which may lead to a private IPv4,
// drop out
const public6 = new BlockList();
public6.addSubnet("2000::", 3, "ipv6");
for (const [network, prefix] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as const) blocked.addSubnet(network, prefix, "ipv6");

export function isPublicAddress(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return !blocked.check(ip, "ipv4");
  return version === 6 && public6.check(ip, "ipv6") && !blocked.check(ip, "ipv6");
}

type Address = { address: string; family: number };
// When even one address is private, the whole host is refused
async function checkedAddresses(host: string): Promise<Address[] | null> {
  const family = isIP(host);
  const addresses = family ? [{ address: host, family }] : await dnsLookup(host, { all: true });
  return addresses.length > 0 && addresses.every((a) => isPublicAddress(a.address)) ? addresses : null;
}

function fetchResponse(url: URL, addresses: Address[], signal: AbortSignal): Promise<IncomingMessage> {
  // The socket gets only the checked address: a second DNS query could return another one
  const lookup: LookupFunction = (_host, options, callback) => (options.all ? callback(null, addresses) : callback(null, addresses[0].address, addresses[0].family));
  return new Promise((ok, error) => {
    const request = (url.protocol === "https:" ? httpsRequest : httpRequest)(
      url,
      {
        agent: false,
        lookup,
        signal,
        headers: { "User-Agent": "Mozilla/5.0 (compatible; LinkPreview/1.0)", Accept: "text/html,application/xhtml+xml", "Accept-Encoding": "identity", "Accept-Language": "pl,en;q=0.8" },
      },
      ok,
    );
    request.on("error", error);
    request.end();
  });
}

async function fetchTitle(address: string, signal: AbortSignal): Promise<string | null> {
  let url = new URL(address);
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    if (!/^https?:$/.test(url.protocol) || !["", "80", "443"].includes(url.port) || url.username || url.password) return null;
    const addresses = await checkedAddresses(url.hostname.replace(/^\[|\]$/g, ""));
    if (!addresses || signal.aborted) return null;
    const response = await fetchResponse(url, addresses, signal);
    try {
      const { location, "content-type": type = "", "content-encoding": encoding = "identity" } = response.headers;
      if ([301, 302, 303, 307, 308].includes(response.statusCode ?? 0) && location) {
        url = new URL(location, url);
        continue;
      }
      if (response.statusCode !== 200 || !/^(text\/html|application\/xhtml\+xml)\s*(;|$)/i.test(type) || encoding !== "identity") return null;
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of response as AsyncIterable<Buffer>) {
        chunks.push(chunk);
        size += chunk.length;
        if (size >= MAX_BYTES) break;
      }
      return readTitle(Buffer.concat(chunks), type, url.pathname === "/");
    } finally {
      response.destroy();
    }
  }
  return null;
}

// A home page is named after the site, a subpage after its own title. At most 120 characters, null = none.
export function readTitle(bytes: Uint8Array, contentType: string, isHome: boolean): string | null {
  bytes = bytes.subarray(0, MAX_BYTES);
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 4096));
  const charset = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1] ?? /<meta[^>]{0,300}charset\s*=\s*["']?([\w-]+)/i.exec(head)?.[1] ?? "utf-8";
  let html: string;
  try {
    html = new TextDecoder(charset).decode(bytes);
  } catch {
    html = new TextDecoder().decode(bytes);
  }
  const meta: Record<string, string> = {};
  for (const [tag] of html.matchAll(/<meta\s[^>]{1,2000}>/gi)) {
    const key = /\b(?:property|name)\s*=\s*["']?(og:site_name|og:title)\b/i.exec(tag)?.[1].toLowerCase();
    const content = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    if (key && content) meta[key] ??= cleanText(content[1] ?? content[2]);
  }
  const title = cleanText(/<title[^>]{0,200}>([^<]{0,2000})/i.exec(html)?.[1] ?? "");
  const [siteName, pageTitle] = [meta["og:site_name"], meta["og:title"]];
  return (isHome ? siteName || pageTitle || title : pageTitle || title || siteName) || null;
}

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", middot: "·", bull: "•", laquo: "«", raquo: "»",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", bdquo: "„", copy: "©", reg: "®", trade: "™", oacute: "ó", Oacute: "Ó", eacute: "é", uuml: "ü", ouml: "ö", auml: "ä",
};
function cleanText(text: string): string {
  const char = (code: number) => (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "");
  const decoded = text.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|(\w{2,8}));/gi, (whole, hex?: string, decimal?: string, entity?: string) =>
    entity ? (ENTITIES[entity] ?? whole) : char(hex ? Number.parseInt(hex, 16) : Number(decimal)),
  );
  // Control and invisible characters (also ones that change the text direction) become a space
  return [...decoded.replace(/[\p{Cc}\p{Cf}\p{Cs}\s]+/gu, " ").trim()].slice(0, 120).join("").trim();
}

// Names in the order of the addresses; when a page cannot be read, the name is the domain without its suffix
export async function linkTitles(urls: string[]): Promise<string[]> {
  const result = urls.map(linkName);
  // e2e tests do not connect to other people's sites
  if (process.env.LINKS_DISABLED === "1") return result;
  const timeout = AbortSignal.timeout(TOTAL_TIMEOUT_MS);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < urls.length && !timeout.aborted; i = next++) {
      const href = linkHref(urls[i]);
      if (!href) continue;
      const signal = AbortSignal.any([timeout, AbortSignal.timeout(LIMIT_MS)]);
      // A DNS response cannot be aborted, so the time limit is also enforced from outside
      const tooLate = new Promise<null>((ok) => signal.addEventListener("abort", () => ok(null), { once: true }));
      const title = await Promise.race([fetchTitle(href, signal).catch(() => null), tooLate]);
      if (title) result[i] = title;
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, urls.length) }, worker));
  return result;
}
