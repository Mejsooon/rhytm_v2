import { Readable } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { lookup, request } = vi.hoisted(() => ({ lookup: vi.fn(), request: vi.fn() }));
vi.mock("node:dns/promises", () => ({ lookup, default: { lookup } }));
vi.mock("node:http", () => ({ request, default: { request } }));
vi.mock("node:https", () => ({ request, default: { request } }));

import { isPublicAddress, linkTitles, readTitle } from "./link-titles";

type Odp = { status?: number; headers: Record<string, string>; body?: string };
const strony: Record<string, Odp> = {};
const html = (body: string): Odp => ({ headers: { "content-type": "text/html; charset=utf-8" }, body });

beforeEach(() => {
  vi.resetAllMocks();
  for (const k of Object.keys(strony)) delete strony[k];
  lookup.mockResolvedValue([{ address: "93.184.215.14", family: 4 }]);
  request.mockImplementation((url: URL, _opcje: unknown, ok: (o: unknown) => void) => {
    const s = strony[url.href];
    return {
      on: vi.fn(),
      end: () => ok(Object.assign(Readable.from(s.body ? [Buffer.from(s.body)] : []), { statusCode: s.status ?? 200, headers: s.headers })),
    };
  });
});

describe("adresy", () => {
  it("wpuszcza tylko publiczne", () => {
    for (const ip of ["93.184.215.14", "2606:2800:21f:cb07:6820:80da:af6b:8b2c"]) expect(isPublicAddress(ip), ip).toBe(true);
    for (const ip of [
      "127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "198.18.0.1",
      "::", "::1", "fe80::1", "fd00::1", "ff02::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:93.184.215.14", "64:ff9b::7f00:1", "2002:7f00:1::", "2001::1", "2001:db8::1", "nie-ip",
    ]) expect(isPublicAddress(ip), ip).toBe(false);
  });
});

describe("linkTitles", () => {
  it("bierze tytuł strony, a gdy się nie uda, domenę", async () => {
    strony["https://ikea.com/pl/pl/planners"] = html("<title>Planery &amp; szafy&nbsp;– IKEA</title>");
    strony["https://roadmap.sh/"] = { headers: { "content-type": "application/pdf" }, body: "x" };
    expect(await linkTitles(["ikea.com/pl/pl/planners", "roadmap.sh"])).toEqual(["Planery & szafy – IKEA", "Roadmap"]);
  });

  it("nie wysyła zapytania do sieci prywatnej: wprost, przez DNS i gdy prywatny jest choć jeden adres", async () => {
    await linkTitles(["http://127.0.0.1/", "http://2130706433/", "http://[::1]/", "http://169.254.169.254/latest/meta-data"]);
    expect(lookup).not.toHaveBeenCalled();
    lookup.mockResolvedValueOnce([{ address: "10.0.0.5", family: 4 }]);
    lookup.mockResolvedValueOnce([{ address: "93.184.215.14", family: 4 }, { address: "fd00::1", family: 6 }]);
    expect(await linkTitles(["wewnetrzny.pl", "mieszany.pl"])).toEqual(["Wewnetrzny", "Mieszany"]);
    expect(request).not.toHaveBeenCalled();
  });

  it("przekierowanie do sieci prywatnej kończy się na pierwszym zapytaniu", async () => {
    for (const location of ["http://127.0.0.1/admin", "http://wewnetrzny.pl/", "ftp://x.pl/", "http://x.pl:8080/", "http://a:b@x.pl/"]) {
      request.mockClear();
      strony["https://zly.pl/"] = { status: 302, headers: { location } };
      lookup.mockImplementation(async (host: string) => [{ address: host === "wewnetrzny.pl" ? "192.168.0.1" : "93.184.215.14", family: 4 }]);
      expect(await linkTitles(["zly.pl"]), location).toEqual(["Zly"]);
      expect(request, location).toHaveBeenCalledTimes(1);
    }
  });

  it("łączy się ze sprawdzonym adresem, bez drugiego pytania DNS i bez ciasteczek", async () => {
    strony["https://x.pl/"] = html("<title>X</title>");
    await linkTitles(["x.pl"]);
    const opcje = request.mock.calls[0][1];
    const gotowe = vi.fn();
    opcje.lookup("x.pl", { all: false }, gotowe);
    opcje.lookup("x.pl", { all: true }, gotowe);
    expect(gotowe.mock.calls).toEqual([[null, "93.184.215.14", 4], [null, [{ address: "93.184.215.14", family: 4 }]]]);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(Object.keys(opcje.headers).map((k) => k.toLowerCase())).not.toContain("cookie");
  });

  it("najwyżej 3 przekierowania", async () => {
    strony["https://petla.pl/"] = { status: 301, headers: { location: "/" } };
    expect(await linkTitles(["petla.pl"])).toEqual(["Petla"]);
    expect(request).toHaveBeenCalledTimes(4);
  });

  it("LINKS_DISABLED: same domeny, bez sieci", async () => {
    vi.stubEnv("LINKS_DISABLED", "1");
    expect(await linkTitles(["https://www.ikea.com/pl"])).toEqual(["Ikea"]);
    expect(lookup).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });
});

describe("readTitle", () => {
  const bajty = (t: string) => new TextEncoder().encode(t);
  it("strona główna ma nazwę serwisu, podstrona swój tytuł", () => {
    const t = bajty(`<meta content='Rhytm' property="og:site_name"><meta property="og:title" content="Cennik"><title>Cennik | Rhytm</title>`);
    expect([readTitle(t, "text/html", true), readTitle(t, "text/html", false)]).toEqual(["Rhytm", "Cennik"]);
    expect(readTitle(bajty("<p>nic</p>"), "text/html", true)).toBeNull();
  });
  it("polskie znaki z nagłówka i z meta; najwyżej 120 znaków w jednej linii", () => {
    const zolw = new Uint8Array([...bajty("<title>"), 0xbf, 0xf3, 0xb3, 0x77, ...bajty("</title>")]);
    expect(readTitle(zolw, "text/html; charset=iso-8859-2", false)).toBe("żółw");
    expect(readTitle(new Uint8Array([...bajty('<meta charset="windows-1250">'), ...zolw]), "text/html", false)).toBe("żółw");
    expect(readTitle(bajty(`<title>a\n‮ b${"c".repeat(300)}</title>`), "text/html", false)).toMatch(/^a bc{117}$/);
    expect(readTitle(bajty("<title>&#379;&#xF3;&nieznana;</title>"), "text/html", false)).toBe("Żó&nieznana;");
  });
});

it("tytułu szuka tylko w pierwszych 128 KB", () => {
  const html = (odstep: number) => new TextEncoder().encode(`${" ".repeat(odstep)}<title>Nazwa</title>`);
  expect(readTitle(html(100_000), "text/html", true)).toBe("Nazwa");
  expect(readTitle(html(132_000), "text/html", true)).toBeNull();
});
