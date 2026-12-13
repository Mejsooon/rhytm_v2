import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { notFound, redirect, loadPage, isBooksPage } = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  redirect: vi.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
  loadPage: vi.fn(),
  isBooksPage: vi.fn(),
}));
vi.mock("next/navigation", () => ({ notFound, redirect }));
vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("@/features/pages/load-page", () => ({ loadPage, isBooksPage }));
vi.mock("@/features/pages/module-view", () => ({ ModuleView: () => null }));

import { ModuleView } from "@/features/pages/module-view";
import StronaPage from "./page";

// Strona opakowuje dane w Suspense; wywołujemy wewnętrzny komponent serwerowy wprost
async function wyrenderujWewnetrzny(id: string) {
  const suspense = StronaPage({ params: Promise.resolve({ id }) }) as ReactElement<{ children: ReactElement }>;
  const wewnetrzny = suspense.props.children as ReactElement<Record<string, unknown>> & {
    type: (p: Record<string, unknown>) => Promise<ReactElement>;
  };
  return wewnetrzny.type(wewnetrzny.props);
}

// Blok tabeli z jednym polem danego typu
function tabela(typ: string) {
  return {
    id: "t1",
    type: "table",
    position: 0,
    content: {},
    fields: [{ id: "f1", name: "Pole", type: typ, config: {}, position: 0, isTitle: false }],
    rows: [],
  };
}

function dane(templateKey: string | null, blocks: unknown[] = [], isSystem = false) {
  return {
    page: { id: "p1", title: "Strona", icon: "", favorite: false, templateKey, position: 0, rowCount: 0, createdAt: "", isSystem },
    blocks,
    today: "2026-11-23",
    timezone: "Europe/Warsaw",
    currency: "PLN",
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  isBooksPage.mockResolvedValue(false);
});

describe("/strony/[id] (Review Focus 4)", () => {
  it("nieistniejąca strona → notFound()", async () => {
    loadPage.mockResolvedValue(null);
    await expect(wyrenderujWewnetrzny("x")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("strona systemowa (moduł Hasła) przekierowuje na /hasla", async () => {
    loadPage.mockResolvedValue(dane(null, [], true));
    await expect(wyrenderujWewnetrzny("p1")).rejects.toThrow("NEXT_REDIRECT");
    expect(redirect).toHaveBeenCalledWith("/hasla");
  });

  it("dawna strona Książek prowadzi do Nauki, także z Kosza (loadPage jej nie oddaje)", async () => {
    isBooksPage.mockResolvedValue(true);
    for (const d of [dane("books"), null]) {
      loadPage.mockResolvedValue(d);
      await expect(wyrenderujWewnetrzny("p1")).rejects.toThrow("NEXT_REDIRECT");
    }
    expect(redirect.mock.calls).toEqual([["/nauka"], ["/nauka"]]);
  });

  it("moduły z katalogu idą do ModuleView", async () => {
    for (const klucz of ["projects", "websites"]) {
      loadPage.mockResolvedValue(dane(klucz));
      expect((await wyrenderujWewnetrzny("p1")).type).toBe(ModuleView);
    }
  });

  it("ukryty moduł otwarty po adresie też idzie do ModuleView", async () => {
    const d = dane("projects");
    loadPage.mockResolvedValue({ ...d, page: { ...d.page, hidden: true } });
    expect((await wyrenderujWewnetrzny("p1")).type).toBe(ModuleView);
  });

  it("moduł zawsze idzie do ModuleView (Sekret istnieje tylko w module Hasła)", async () => {
    loadPage.mockResolvedValue(dane("projects", [tabela("secret")]));
    expect((await wyrenderujWewnetrzny("p1")).type).toBe(ModuleView);
  });

  it("strona z tabelą bez pola Sekret idzie do ModuleView", async () => {
    loadPage.mockResolvedValue(dane("projects", [tabela("text")]));
    expect((await wyrenderujWewnetrzny("p1")).type).toBe(ModuleView);
  });
});
