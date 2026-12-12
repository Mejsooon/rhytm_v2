import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { loadTemplates } = vi.hoisted(() => ({ loadTemplates: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
  }),
}));
vi.mock("@/features/sport/load-sport", () => ({ loadTemplates }));
vi.mock("@/features/sport/templates-list", () => ({
  TemplatesList: () => null,
}));

import SzablonyPage from "./page";

// Strona opakowuje dane w Suspense; wywołujemy wewnętrzny komponent serwerowy wprost
async function deleteId(params: Record<string, string>) {
  const suspense = SzablonyPage({
    searchParams: Promise.resolve(params),
  }) as ReactElement<{ children: ReactElement }>;
  const wewnetrzny = suspense.props.children as ReactElement<
    Record<string, unknown>
  > & { type: (p: Record<string, unknown>) => Promise<ReactElement> };
  const wynik = (await wewnetrzny.type(wewnetrzny.props)) as ReactElement<{
    deleteId: string | null;
  }>;
  return wynik.props.deleteId;
}

beforeEach(() => {
  vi.clearAllMocks();
  loadTemplates.mockResolvedValue({ templates: [] });
});

describe("/sport/szablony", () => {
  it("?usun= trafia do listy jako deleteId, bez niego null", async () => {
    expect(await deleteId({ usun: "abc" })).toBe("abc");
    expect(await deleteId({})).toBeNull();
    expect(loadTemplates).toHaveBeenCalledWith(expect.anything(), "u1");
  });
});
