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

import TemplatesPage from "./page";

// The page wraps its data in Suspense; call the inner server component directly
async function deleteId(params: Record<string, string>) {
  const suspense = TemplatesPage({
    searchParams: Promise.resolve(params),
  }) as ReactElement<{ children: ReactElement }>;
  const inner = suspense.props.children as ReactElement<
    Record<string, unknown>
  > & { type: (p: Record<string, unknown>) => Promise<ReactElement> };
  const result = (await inner.type(inner.props)) as ReactElement<{
    deleteId: string | null;
  }>;
  return result.props.deleteId;
}

beforeEach(() => {
  vi.clearAllMocks();
  loadTemplates.mockResolvedValue({ templates: [] });
});

describe("/sport/szablony", () => {
  it("`?usun=` reaches the list as deleteId, null without it", async () => {
    expect(await deleteId({ usun: "abc" })).toBe("abc");
    expect(await deleteId({})).toBeNull();
    expect(loadTemplates).toHaveBeenCalledWith(expect.anything(), "u1");
  });
});
