import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { ACCOUNT_MODULES, hrefAllowed, TILE_KEYS, type AccountModule, type TileKey } from "@/features/modules/model";
import { formatMoney } from "@/features/money/model";
import { isHealthHref } from "@/features/health/consent";
import type { ModuleTiles, PhoneModules, PhoneSearchGroup } from "@/features/phone/contract";
import { isUnlimited, LIMIT_INFO } from "@/features/plan/limits";
import { plPlural, type SportItem, sportStatus } from "@/features/sport/model";
import { localClock } from "@/features/travel/model";

import { clockText, decimal } from "~/screens/today/words";

export const LIMIT = LIMIT_INFO.modules.limit;
export const HEALTH_TILES: readonly TileKey[] = ["sport", "odzywianie"];
export const modulesText = (n: number) => plPlural(n, "moduł", "moduły", "modułów");

const ABOUT = new Map(ACCOUNT_MODULES.map((module) => [module.key as TileKey, module]));
export const labelOf = (key: TileKey) => ABOUT.get(key)?.label ?? "Sport";
export const aboutOf = (key: AccountModule) => ABOUT.get(key)!.about;

// Sport is always there; what the saved order does not know comes last, in the usual order
export function tilesOf({ modules, order }: Pick<PhoneModules, "modules" | "order">): TileKey[] {
  const here = TILE_KEYS.filter((key) => key === "sport" || modules.includes(key));
  return [...order.filter((key) => here.includes(key)), ...here.filter((key) => !order.includes(key))];
}
export const missingFrom = (modules: readonly AccountModule[]) => ACCOUNT_MODULES.map(({ key }) => key).filter((key) => !modules.includes(key));
// An unknown plan does not stop anybody here: the server does
export const isFull = ({ plan, modules }: Pick<PhoneModules, "plan" | "modules">) => plan !== null && !isUnlimited(plan) && modules.length >= LIMIT;

export function moved(keys: TileKey[], key: TileKey, to: number): TileKey[] {
  const others = keys.filter((other) => other !== key);
  return [...others.slice(0, to), key, ...others.slice(to)];
}

// `now`: something is on, `risk`: something needs attention. Bars: parts of the width, each with its own shade.
export type Shade = "none" | "light" | "main" | "strong" | "risk";
export type Bar = { from: number; width: number; shade: Shade };
export type Tile = { value: string; detail: string; tone?: "now" | "risk"; days?: Shade[]; bars?: Bar[][]; route?: boolean };

const EMPTY: Record<TileKey, [string, string]> = {
  sport: ["0 treningów", "zaplanuj pierwszy"],
  pieniadze: ["0", "dodaj pierwszy wydatek"],
  nauka: ["0", "dodaj książkę albo kurs"],
  projekty: ["0 w toku", "dodaj pierwszy projekt"],
  podroze: ["0 wyjazdów", "zaplanuj pierwszy"],
  odzywianie: ["0 kcal", "dodaj pierwszy posiłek"],
};
const FLAT: Bar[][] = [[{ from: 0, width: 100, shade: "none" }]];
const empty = (key: TileKey, value = EMPTY[key][0]): Tile => ({ value, detail: EMPTY[key][1], bars: FLAT });
const CLOSED: Tile = { value: "Bez zgody", detail: "dotknij, żeby włączyć", bars: FLAT };
// The other tiles do not wait for the one that failed
const UNKNOWN: Tile = { value: "–", detail: "nie udało się wczytać", bars: FLAT };
const OLD: Tile = { value: "–", detail: "brak danych z dziś", bars: FLAT };

// Parts next to each other with a gap between them; `part` out of 1
function filled(parts: { part: number; shade: Shade }[], rest: Shade): Bar[] {
  const bars: Bar[] = [];
  let from = 0;
  for (const { part, shade } of parts) {
    const width = Math.min(100 - from, Math.max(0, part * 100));
    if (width < 1) continue;
    bars.push({ from, width, shade });
    from = Math.min(100, from + width + 2);
  }
  if (from < 99) bars.push({ from, width: 100 - from, shade: rest });
  return bars;
}

type Now = { today: IsoDate; nowMin: number };
type Data<Key extends TileKey> = NonNullable<ModuleTiles[Key]>;

function sport({ isEmpty, items, from }: Data<"sport">, now: Now, clock: "24" | "12"): Tile {
  if (isEmpty) return empty("sport");
  // The week of an older copy is over
  if (addDays(from, 6) < now.today) return OLD;
  const known = items.map((item) => ({ ...item, status: sportStatus(item as SportItem, now) }));
  const days = Array.from({ length: 7 }, (_, i): Shade => {
    const day = known.filter(({ date }) => date === addDays(from, i));
    if (day.some(({ status }) => status === "done")) return "strong";
    if (day.some(({ status }) => status === "live" || status === "toConfirm")) return "main";
    return day.some(({ status }) => status === "planned") ? "light" : "none";
  });
  const live = known.find(({ status }) => status === "live");
  if (live) return { value: live.title, detail: `trwa do ${clockText(live.startMin + live.durationMin, clock)}`, tone: "now", days };
  const next = known.filter(({ status, date }) => status === "planned" && date === now.today).sort((a, b) => a.startMin - b.startMin)[0];
  if (next) return { value: next.title, detail: `dziś o ${clockText(next.startMin, clock)}`, days };
  const done = known.filter(({ status }) => status === "done").length;
  return known.length > 0 ? { value: `${done} z ${known.length}`, detail: "treningi w tym tygodniu", days } : { value: "0 treningów", detail: "w tym tygodniu", days };
}

function money({ isEmpty, month, currency, left, income, spent, limits }: Data<"pieniadze">, { today }: Now): Tile {
  if (isEmpty) return empty("pieniadze", `0 ${currency}`);
  if (month !== today.slice(0, 7)) return OLD;
  const [used, all] = limits ? [limits.spent, limits.sum] : [spent, income];
  const isOver = left < 0;
  return { value: formatMoney(Math.abs(left), currency, 0), detail: isOver ? "wydane ponad przychód" : "zostało do wydania", ...(isOver && { tone: "risk" }), bars: [filled([{ part: all > 0 ? used / all : used > 0 ? 1 : 0, shade: "main" }], "light")] };
}

const MOST_HOURS = 10;
function learn({ isEmpty, date, minutes, goalHours }: Data<"nauka">, { today }: Now): Tile {
  const goal = `${decimal(goalHours)} h`;
  if (isEmpty) return empty("nauka", `0 z ${goal}`);
  if (date !== today) return OLD;
  const count = Number.isInteger(goalHours) && goalHours <= MOST_HOURS ? Math.max(1, goalHours) : 1;
  const step = 100 / count;
  const share = Math.min(1, minutes / (goalHours * 60)) * count;
  const bars = Array.from({ length: count }, (_, i): Bar[] => {
    const width = step - (count > 1 ? 2 : 0);
    const part = Math.max(0, Math.min(1, share - i)) * width;
    const from = i * step;
    return [{ from, width, shade: "light" }, ...(part > 0 ? [{ from, width: part, shade: "main" as const }] : [])];
  });
  return { value: `${Math.floor(minutes / 60)}:${String(Math.round(minutes % 60)).padStart(2, "0")} z ${goal}`, detail: "w ostatnich 7 dniach", bars: [bars.flat()] };
}

const MOST_PROJECTS = 4;
function projects({ isEmpty, active }: Data<"projekty">): Tile {
  if (isEmpty) return empty("projekty");
  const risky = active.filter(({ isAtRisk }) => isAtRisk).length;
  const detail = risky > 0 ? plPlural(risky, "zagrożony", "zagrożone", "zagrożonych") : active.length > 0 ? "żaden nie jest zagrożony" : "wszystkie skończone albo czekają";
  const bars = active.slice(0, MOST_PROJECTS).map(({ done, total, isAtRisk }): Bar[] => [
    { from: 0, width: 100, shade: "none" },
    ...(done > 0 ? [{ from: 0, width: (done / total) * 100, shade: isAtRisk ? ("risk" as const) : ("main" as const) }] : []),
  ]);
  return { value: `${active.length} w toku`, detail, ...(risky > 0 && { tone: "risk" }), bars: bars.length > 0 ? bars : FLAT };
}

const daysBetween = (from: IsoDate, to: IsoDate) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
function travel({ isEmpty, next }: Data<"podroze">, { today }: Now): Tile {
  if (isEmpty) return empty("podroze");
  if (!next || next.end < today) return { value: "0 wyjazdów", detail: "zaplanuj następny", route: true };
  const away = daysBetween(today, next.start);
  if (away > 0) return { value: `za ${plPlural(away, "dzień", "dni", "dni")}`, detail: next.title, route: true };
  return { value: `dzień ${1 - away} z ${daysBetween(next.start, next.end) + 1}`, detail: next.title, tone: "now", route: true };
}

const kcalText = (n: number) => `${String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} kcal`;
function food({ isEmpty, date, eaten, planned, target }: Data<"odzywianie">, { today }: Now): Tile {
  if (isEmpty) return empty("odzywianie");
  if (date !== today) return OLD;
  const left = target - eaten - planned;
  const all = Math.max(target, eaten + planned, 1);
  return { value: kcalText(left), detail: left < 0 ? "ponad cel na dziś" : "wolne na dziś", ...(left < 0 && { tone: "risk" }), bars: [filled([{ part: eaten / all, shade: "main" }, { part: planned / all, shade: "light" }], "none")] };
}

export function tileOf(key: TileKey, { tiles, hasHealth, timezone, clock }: Pick<PhoneModules, "tiles" | "hasHealth" | "timezone" | "clock">, at: Date): Tile {
  if (!hasHealth && HEALTH_TILES.includes(key)) return CLOSED;
  const now = localClock(timezone, at);
  switch (key) {
    case "sport":
      return tiles.sport ? sport(tiles.sport, now, clock) : UNKNOWN;
    case "pieniadze":
      return tiles.pieniadze ? money(tiles.pieniadze, now) : UNKNOWN;
    case "nauka":
      return tiles.nauka ? learn(tiles.nauka, now) : UNKNOWN;
    case "projekty":
      return tiles.projekty ? projects(tiles.projekty) : UNKNOWN;
    case "podroze":
      return tiles.podroze ? travel(tiles.podroze, now) : UNKNOWN;
    case "odzywianie":
      return tiles.odzywianie ? food(tiles.odzywianie, now) : UNKNOWN;
  }
}

export function vaultText(vault: PhoneModules["vault"], isUnlocked: boolean): string {
  const state = isUnlocked ? "sejf odblokowany" : "sejf zablokowany";
  if (!vault) return state;
  return vault.isSet ? `${state}, ${plPlural(vault.entries, "wpis", "wpisy", "wpisów")}` : "ustaw hasło główne sejfu";
}

export const QUICK_ACTIONS = [
  { label: "Dodaj blok", add: "block" },
  { label: "Szybkie dodawanie", add: "quick" },
  { label: "Nowy nawyk", add: "habit" },
  { label: "Zapisz bieg", add: "run", needs: "sport" },
  { label: "Zapisz trening na siłowni", add: "gym", needs: "sport" },
  { label: "Zapisz sen", add: "sleep", isHealth: true },
  { label: "Dodaj posiłek", needs: "odzywianie" },
  { label: "Nowy wyjazd", needs: "podroze" },
  { label: "Nowa strona", isPage: true },
] as const satisfies { label: string; add?: string; needs?: TileKey; isHealth?: boolean; isPage?: boolean }[];
export type QuickAction = (typeof QUICK_ACTIONS)[number];

// The first item of the menu of a held tile
export const TILE_ACTIONS: Record<TileKey, { label: string; add?: "gym" }> = {
  sport: { label: "Zapisz trening", add: "gym" },
  pieniadze: { label: "Dodaj transakcję" },
  nauka: { label: "Dodaj książkę" },
  projekty: { label: "Dodaj projekt" },
  podroze: { label: "Nowy wyjazd" },
  odzywianie: { label: "Dodaj posiłek" },
};

const fold = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l");
const matches = (text: string, query: string) => fold(query).split(/\s+/).every((word) => fold(text).includes(word));

export function quickActions(query: string, { modules, hasHealth }: Pick<PhoneModules, "modules" | "hasHealth">): QuickAction[] {
  return QUICK_ACTIONS.filter((action) => {
    const needs: TileKey | undefined = "needs" in action ? action.needs : undefined;
    const isHealth = "isHealth" in action || (needs !== undefined && HEALTH_TILES.includes(needs));
    return (hasHealth || !isHealth) && (needs === undefined || needs === "sport" || modules.includes(needs)) && matches(action.label, query.trim());
  });
}

export type Found = PhoneSearchGroup["items"][number];
// A module can be removed, or the consent taken back, after something from it was opened
export const stillOpen = (items: Found[], { modules, hasHealth }: Pick<PhoneModules, "modules" | "hasHealth">) => items.filter(({ href }) => hrefAllowed(href, modules) && (hasHealth || !isHealthHref(href)));

const MOST_RECENT = 5;
export const withRecent = (items: Found[], item: Found) => [item, ...items.filter(({ href, title }) => href !== item.href || title !== item.title)].slice(0, MOST_RECENT);
