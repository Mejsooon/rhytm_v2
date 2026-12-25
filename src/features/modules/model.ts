// Modules the user adds to the account (profiles.modules). Every account has Today, Calendar, Sport, Habits and
// Passwords.
export const ACCOUNT_MODULES = [
  { key: "pieniadze", label: "Pieniądze", href: "/pieniadze", about: "Wydatki, limity i subskrypcje" },
  { key: "nauka", label: "Nauka", href: "/nauka", about: "Książki i kursy" },
  { key: "projekty", label: "Projekty", href: "/projekty", about: "Kamienie, zadania i terminy" },
  { key: "podroze", label: "Podróże", href: "/podroze", about: "Plan, rezerwacje i budżet wyjazdu" },
  { key: "odzywianie", label: "Odżywianie", href: "/odzywianie", about: "Kalorie, przepisy i zakupy" },
] as const;

export type AccountModule = (typeof ACCOUNT_MODULES)[number]["key"];
export const MODULE_KEYS: AccountModule[] = ACCOUNT_MODULES.map((m) => m.key);

// The tiles of the phone's "Moduły" screen, in their usual order. Every account has Sport.
export type TileKey = "sport" | AccountModule;
export const TILE_KEYS: TileKey[] = ["sport", ...MODULE_KEYS];

// null = the address is outside these modules
export function moduleOfHref(href: string): AccountModule | null {
  return ACCOUNT_MODULES.find((m) => href === m.href || href.startsWith(`${m.href}/`) || href.startsWith(`${m.href}?`))?.key ?? null;
}

export function hrefAllowed(href: string, modules: readonly AccountModule[]): boolean {
  const accountModule = moduleOfHref(href);
  return accountModule === null || modules.includes(accountModule);
}

export function withoutRemovedModules<G extends { items: { href: string }[] }>(groups: G[], modules: readonly AccountModule[]): G[] {
  return groups
    .map((g) => ({ ...g, items: g.items.filter((i) => hrefAllowed(i.href, modules)) }))
    .filter((g) => g.items.length > 0);
}
