import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { notFound, loadTemplate } = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  loadTemplate: vi.fn(),
}));
vi.mock("next/navigation", () => ({ notFound, redirect: vi.fn() }));
vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
  }),
}));
vi.mock("@/features/sport/load-sport", () => ({ loadTemplate }));
vi.mock("@/features/sport/template-editor", () => ({
  TemplateEditor: () => null,
}));

import EditTemplatePage from "./page";

async function renderInner(id: string) {
  const suspense = EditTemplatePage({
    params: Promise.resolve({ id }),
  }) as ReactElement<{ children: ReactElement }>;
  const inner = suspense.props.children as ReactElement<
    Record<string, unknown>
  > & { type: (p: Record<string, unknown>) => Promise<ReactElement> };
  return inner.type(inner.props);
}

beforeEach(() => vi.clearAllMocks());

describe("/sport/szablony/[id]", () => {
  it("missing or someone else's template → notFound()", async () => {
    loadTemplate.mockResolvedValue(null);
    await expect(renderInner("zly")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(loadTemplate).toHaveBeenCalledWith(expect.anything(), "u1", "zly");
  });

  it("an existing template reaches the editor", async () => {
    const template = { id: "t1", items: [] };
    loadTemplate.mockResolvedValue({
      profile: { clock: "24" },
      exercises: [],
      template,
    });
    const result = (await renderInner("t1")) as ReactElement<{
      data: { template: unknown };
    }>;
    expect(result.props.data.template).toBe(template);
    expect(notFound).not.toHaveBeenCalled();
  });
});
