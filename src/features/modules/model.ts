// Moduły, które użytkownik dodaje do konta (profiles.modules). Dziś, Kalendarz, Sport, Nawyki i sen oraz Hasła ma każde konto.
export const ACCOUNT_MODULES = [
  { key: "pieniadze", label: "Pieniądze", href: "/pieniadze", about: "Wydatki, limity i subskrypcje" },
  { key: "nauka", label: "Nauka", href: "/nauka", about: "Książki i kursy" },
  { key: "projekty", label: "Projekty", href: "/projekty", about: "Kamienie, zadania i terminy" },
  { key: "podroze", label: "Podróże", href: "/podroze", about: "Plan, rezerwacje i budżet wyjazdu" },
  { key: "odzywianie", label: "Odżywianie", href: "/odzywianie", about: "Kalorie, przepisy i zakupy" },
] as const;

export type AccountModule = (typeof ACCOUNT_MODULES)[number]["key"];
export const MODULE_KEYS: AccountModule[] = ACCOUNT_MODULES.map((m) => m.key);

// Moduł, do którego prowadzi adres; null = adres spoza modułów z listy
export function moduleOfHref(href: string): AccountModule | null {
  return ACCOUNT_MODULES.find((m) => href === m.href || href.startsWith(`${m.href}/`) || href.startsWith(`${m.href}?`))?.key ?? null;
}

// Czy adres jest dostępny na koncie z tymi modułami
export function hrefAllowed(href: string, modules: readonly AccountModule[]): boolean {
  const modul = moduleOfHref(href);
  return modul === null || modules.includes(modul);
}

// Grupy wyników szukania bez pozycji z modułów spoza konta; pusta grupa znika
export function withoutRemovedModules<G extends { items: { href: string }[] }>(groups: G[], modules: readonly AccountModule[]): G[] {
  return groups
    .map((g) => ({ ...g, items: g.items.filter((i) => hrefAllowed(i.href, modules)) }))
    .filter((g) => g.items.length > 0);
}
