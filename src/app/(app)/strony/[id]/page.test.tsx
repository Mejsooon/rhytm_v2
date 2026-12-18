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
import UserPageRoute from "./page";

// The page wraps its data in Suspense; call the inner server component directly
async function renderPage(query: { wiersz?: string | string[]; nowa?: string } = {}) {
  const suspense = UserPageRoute({ params: Promise.resolve({ id: "p1" }), searchParams: Promise.resolve(query) }) as ReactElement<{ children: ReactElement }>;
  const inner = suspense.props.children as ReactElement<Record<string, unknown>> & {
    type: (p: Record<string, unknown>) => Promise<ReactElement<{ data: unknown; open: unknown; fresh: boolean }>>;
  };
  return inner.type(inner.props);
}
const pageData = { page: { id: "p1" } };

beforeEach(() => {
  vi.clearAllMocks();
  movedPageHref.mockResolvedValue(null);
  loadPage.mockResolvedValue(pageData);
  rowPath.mockResolvedValue([]);
});

describe("/strony/[id]", () => {
  it("missing page → notFound()", async () => {
    loadPage.mockResolvedValue(null);
    await expect(renderPage()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("a module (Passwords, the former Books) leads to its own address, also when the page cannot be loaded", async () => {
    loadPage.mockResolvedValue(null);
    for (const href of ["/hasla", "/nauka"]) {
      movedPageHref.mockResolvedValue(href);
      await expect(renderPage()).rejects.toThrow("NEXT_REDIRECT");
      expect(redirect).toHaveBeenLastCalledWith(href);
    }
  });

  it("`?wiersz=` gives the path to the row, `?nowa=1` a fresh page; several values at once open nothing", async () => {
    const path = [{ databaseId: "b1", rowId: "w0" }, { databaseId: "b2", rowId: "w1" }];
    rowPath.mockResolvedValue(path);
    const result = await renderPage({ wiersz: "w1", nowa: "1" });
    expect(result.type).toBe(PageScreen);
    expect(result.props).toMatchObject({ data: pageData, open: path, fresh: true });
    expect(rowPath).toHaveBeenCalledWith("p1", "w1");
    expect((await renderPage({ wiersz: ["w1", "w2"] })).props).toMatchObject({ open: [], fresh: false });
  });
});
