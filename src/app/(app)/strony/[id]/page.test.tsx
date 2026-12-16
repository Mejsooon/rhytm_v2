import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { notFound, redirect, loadPage, movedPageHref, rowPath } = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  redirect: vi.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
  loadPage: vi.fn(),
  movedPageHref: vi.fn(),
  rowPath: vi.fn(),
}));
vi.mock("next/navigation", () => ({ notFound, redirect }));
vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("@/features/pages/load-page", () => ({ loadPage, movedPageHref, rowPath }));
vi.mock("@/features/pages/view/page-screen", () => ({ PageScreen: () => null }));

import { PageScreen } from "@/features/pages/view/page-screen";
import StronaPage from "./page";

// Strona opakowuje dane w Suspense; wywołujemy wewnętrzny komponent serwerowy wprost
async function wyrenderuj(query: { wiersz?: string | string[]; nowa?: string } = {}) {
  const suspense = StronaPage({ params: Promise.resolve({ id: "p1" }), searchParams: Promise.resolve(query) }) as ReactElement<{ children: ReactElement }>;
  const wewnetrzny = suspense.props.children as ReactElement<Record<string, unknown>> & {
    type: (p: Record<string, unknown>) => Promise<ReactElement<{ data: unknown; open: unknown; fresh: boolean }>>;
  };
  return wewnetrzny.type(wewnetrzny.props);
}
const strona = { page: { id: "p1" } };

beforeEach(() => {
  vi.clearAllMocks();
  movedPageHref.mockResolvedValue(null);
  loadPage.mockResolvedValue(strona);
  rowPath.mockResolvedValue([]);
});

describe("/strony/[id]", () => {
  it("nieistniejąca strona → notFound()", async () => {
    loadPage.mockResolvedValue(null);
    await expect(wyrenderuj()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("moduł (Hasła, dawne Książki) prowadzi pod swój adres, także gdy strony nie da się wczytać", async () => {
    loadPage.mockResolvedValue(null);
    for (const adres of ["/hasla", "/nauka"]) {
      movedPageHref.mockResolvedValue(adres);
      await expect(wyrenderuj()).rejects.toThrow("NEXT_REDIRECT");
      expect(redirect).toHaveBeenLastCalledWith(adres);
    }
  });

  it("?wiersz= podaje drogę do wiersza, ?nowa=1 świeżą stronę; kilka wartości naraz nic nie otwiera", async () => {
    const droga = [{ databaseId: "b1", rowId: "w0" }, { databaseId: "b2", rowId: "w1" }];
    rowPath.mockResolvedValue(droga);
    const wynik = await wyrenderuj({ wiersz: "w1", nowa: "1" });
    expect(wynik.type).toBe(PageScreen);
    expect(wynik.props).toMatchObject({ data: strona, open: droga, fresh: true });
    expect(rowPath).toHaveBeenCalledWith("p1", "w1");
    expect((await wyrenderuj({ wiersz: ["w1", "w2"] })).props).toMatchObject({ open: [], fresh: false });
  });
});
