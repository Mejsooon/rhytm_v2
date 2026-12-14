import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

const { loadTemplates, loadUsedExercises } = vi.hoisted(() => ({ loadTemplates: vi.fn(), loadUsedExercises: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
  }),
}));
vi.mock("@/features/sport/load-sport", () => ({ loadTemplates, loadUsedExercises }));
vi.mock("@/features/sport/template-editor", () => ({
  TemplateEditor: () => null,
}));

import NowySzablonPage from "./page";

describe("/sport/szablony/nowy", () => {
  it("pusty edytor z profilem i ćwiczeniami użytkownika", async () => {
    const profile = { clock: "12" };
    const exercises = [{ id: "e1" }];
    loadTemplates.mockResolvedValue({ profile, exercises, templates: [] });
    loadUsedExercises.mockResolvedValue(["e1"]);
    const suspense = NowySzablonPage({ searchParams: Promise.resolve({ plan: "plan=2026-11-20&od=18%3A00" }) }) as ReactElement<{
      children: ReactElement;
    }>;
    const wewnetrzny = suspense.props.children as ReactElement<
      Record<string, unknown>
    > & { type: (p: Record<string, unknown>) => Promise<ReactElement> };
    const wynik = (await wewnetrzny.type(wewnetrzny.props)) as ReactElement<{
      data: unknown;
      plan: string | null;
    }>;
    expect(wynik.props.data).toEqual({ profile, exercises, template: null, used: ["e1"] });
    expect(wynik.props.plan).toBe("plan=2026-11-20&od=18%3A00");
  });
});
