import { missingFrom, moved, quickActions, stillOpen, tileOf, tilesOf, withRecent } from "./model";
import { sampleModules } from "./sample-modules";

const at = (time: string) => new Date(`2026-11-17T${time}:00+01:00`);
const data = sampleModules();

it("keeps Sport and puts modules the saved order does not know last", () => {
  expect(tilesOf({ modules: ["nauka", "pieniadze"], order: ["nauka", "podroze"] })).toEqual(["nauka", "sport", "pieniadze"]);
  expect(missingFrom(["pieniadze", "nauka", "projekty"])).toEqual(["podroze", "odzywianie"]);
  expect(moved(["sport", "nauka", "pieniadze"], "pieniadze", 0)).toEqual(["pieniadze", "sport", "nauka"]);
});

it("says what is on now, and what is next", () => {
  expect(tileOf("sport", data, at("16:20"))).toMatchObject({ value: "Bieg 10 km", detail: "trwa do 17:00", tone: "now" });
  expect(tileOf("sport", data, at("12:00"))).toMatchObject({ value: "Bieg 10 km", detail: "dziś o 16:00" });
  const tiles = { ...data.tiles, podroze: { isEmpty: false, next: { title: "Lizbona", start: "2026-11-16", end: "2026-11-20" } } };
  expect(tileOf("podroze", { ...data, tiles }, at("12:00"))).toMatchObject({ value: "dzień 2 z 5", tone: "now" });
});

it("does not show a day or a week that is over as the current one", () => {
  const food = { isEmpty: false, date: "2026-11-16", eaten: 900, planned: 0, target: 2000 };
  expect(tileOf("odzywianie", { ...data, tiles: { ...data.tiles, odzywianie: food } }, at("12:00")).detail).toBe("brak danych z dziś");
  for (const key of ["sport", "nauka"] as const) expect(tileOf(key, data, new Date("2026-11-23T12:00:00+01:00")).detail).toBe("brak danych z dziś");
  expect(tileOf("pieniadze", data, new Date("2026-12-01T12:00:00+01:00")).detail).toBe("brak danych z dziś");
});

it("keeps every bar inside the tile", () => {
  const tiles = { ...data.tiles, odzywianie: { isEmpty: false, date: "2026-11-17", eaten: 3000, planned: 500, target: 2000 }, pieniadze: { isEmpty: false, month: "2026-11", currency: "zł", left: -5000, income: 0, spent: 5000, limits: null } };
  for (const key of ["odzywianie", "pieniadze", "nauka", "projekty"] as const) {
    for (const { from, width } of tileOf(key, { ...data, tiles }, at("12:00")).bars!.flat()) {
      expect(width).toBeGreaterThan(0);
      expect(from + width).toBeLessThanOrEqual(100);
    }
  }
});

it("hides numbers about health without the consent, and shows which tile failed", () => {
  expect(tileOf("sport", { ...data, hasHealth: false }, at("12:00")).value).toBe("Bez zgody");
  expect(tileOf("nauka", { ...data, tiles: { ...data.tiles, nauka: null } }, at("12:00")).detail).toBe("nie udało się wczytać");
});

it("offers only actions the account can use", () => {
  const labels = (query: string, account = data) => quickActions(query, account).map(({ label }) => label);
  expect(labels("silow")).toEqual(["Zapisz trening na siłowni"]);
  expect(labels("posilek")).toEqual([]);
  expect(labels("", { ...data, hasHealth: false })).toEqual(["Dodaj blok", "Szybkie dodawanie", "Nowy nawyk", "Nowa strona"]);
});

it("remembers five opened things once each, without those from removed modules", () => {
  const item = (href: string) => ({ title: href, meta: "", href });
  const items = ["/a", "/b", "/c", "/d", "/e"].map(item);
  expect(withRecent(items, item("/c")).map(({ href }) => href)).toEqual(["/c", "/a", "/b", "/d", "/e"]);
  expect(withRecent(items, item("/f"))).toHaveLength(5);
  expect(stillOpen([item("/podroze/1"), item("/nauka/1"), item("/sport/1")], { ...data, hasHealth: false })).toEqual([item("/nauka/1")]);
});
