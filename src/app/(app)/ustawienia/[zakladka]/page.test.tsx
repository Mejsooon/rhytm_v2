import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { odczyty, tabele } = vi.hoisted(() => ({
  odczyty: {
    extra: { data: null, error: null } as { data: unknown; error: unknown },
    // Liczba bloków na kategorię z odpowiedzi „count”; wiersze celowo puste (head: true)
    bloki: {} as Record<string, number>,
  },
  tabele: [] as string[],
}));

// Łańcuch zapytania Supabase: kolumny z select() rozstrzygają, który odczyt to „extra”
function zapytanie(tabela: string) {
  tabele.push(tabela);
  let kolumny = "";
  const q: Record<string, unknown> = {};
  let kategoria = "";
  const wynik = () => {
    if (tabela === "notification_settings" && kolumny.includes("sport_enabled")) return odczyty.extra;
    if (tabela === "notification_settings") return { data: null, error: null };
    if (tabela === "blocks") return { data: null, count: odczyty.bloki[kategoria] ?? 0, error: null };
    if (tabela === "categories") return { data: [{ id: "a" }, { id: "b" }, { id: "c" }], error: null };
    if (tabela === "profiles") return { data: { timezone: "Europe/Warsaw" }, error: null };
    return { data: [], error: null };
  };
  for (const m of ["eq", "order", "is"]) q[m] = () => q;
  q.eq = (kol: string, w: string) => {
    if (kol === "category_id") kategoria = w;
    return q;
  };
  q.select = (k: string) => {
    kolumny = k;
    return q;
  };
  q.maybeSingle = async () => wynik();
  q.then = (res: (v: unknown) => unknown) => Promise.resolve(wynik()).then(res);
  return q;
}
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u-1" } } }) },
    from: zapytanie,
  }),
}));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
  redirect: vi.fn(() => {
    throw new Error("redirect");
  }),
}));
vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));

import { NotificationsTab } from "@/features/notifications/notifications-card";
import { CategoriesCard } from "@/features/settings/categories-card";
import ZakladkaPage from "./page";

// Szuka w drzewie elementu o danej nazwie funkcji (komponenty serwerowe strony nie są eksportowane)
function znajdz(wezel: ReactNode, nazwa: string): ReactElement<Record<string, unknown>> | null {
  if (Array.isArray(wezel)) {
    for (const d of wezel) {
      const w = znajdz(d, nazwa);
      if (w) return w;
    }
    return null;
  }
  if (!isValidElement(wezel)) return null;
  const el = wezel as ReactElement<Record<string, unknown>>;
  if ((el.type as { name?: string }).name === nazwa) return el;
  return znajdz(el.props.children as ReactNode, nazwa);
}

async function ustawienia() {
  const drzewo = await ZakladkaPage({
    params: Promise.resolve({ zakladka: "powiadomienia" }),
    searchParams: Promise.resolve({}),
  });
  const el = znajdz(drzewo, "Powiadomienia")!;
  const wynik = (await (el.type as (p: unknown) => Promise<ReactElement>)(el.props)) as ReactElement<{
    settings: { extra: unknown };
  }>;
  expect(wynik.type).toBe(NotificationsTab);
  return wynik.props.settings;
}

describe("/ustawienia/powiadomienia — odczyt nowych kolumn", () => {
  beforeEach(() => vi.clearAllMocks());

  it("stara baza: błąd odczytu nowych kolumn → strona się renderuje, extra: null", async () => {
    odczyty.extra = { data: null, error: { code: "42703", message: "column does not exist" } };
    expect((await ustawienia()).extra).toBeNull();
  });

  it("nowa baza bez wiersza → wartości domyślne", async () => {
    odczyty.extra = { data: null, error: null };
    expect((await ustawienia()).extra).toEqual({ sport: true, records: true, streaks: true, renewed: false });
  });

  it("nowa baza z wierszem → wartości z bazy", async () => {
    odczyty.extra = {
      data: { sport_enabled: false, records_enabled: true, streaks_enabled: false, renewed_enabled: true },
      error: null,
    };
    expect((await ustawienia()).extra).toEqual({ sport: false, records: true, streaks: false, renewed: true });
  });
});

describe("/ustawienia/kalendarz — liczba bloków przy kategoriach", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tabele.length = 0;
  });

  it("liczby bloków z odpowiedzi „count” (head), po jednym zapytaniu na kategorię", async () => {
    odczyty.bloki = { a: 1, b: 2000 };
    const drzewo = await ZakladkaPage({
      params: Promise.resolve({ zakladka: "kalendarz" }),
      searchParams: Promise.resolve({}),
    });
    const el = znajdz(drzewo, "Kalendarz")!;
    const wynik = (await (el.type as (p: unknown) => Promise<ReactElement>)(el.props)) as ReactElement<{
      children: ReactElement<{ blockCounts?: Record<string, number> }>[];
    }>;
    const karta = wynik.props.children.find((d) => d.type === CategoriesCard)!;
    expect(karta.props.blockCounts).toEqual({ a: 1, b: 2000, c: 0 });
    expect(tabele.filter((t) => t === "blocks")).toHaveLength(3);
  });
});
