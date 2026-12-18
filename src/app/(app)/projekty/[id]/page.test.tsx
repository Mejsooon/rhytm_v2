import type { ReactElement } from "react";
import { expect, it, vi } from "vitest";

const { notFound, loadProjects } = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  loadProjects: vi.fn(),
}));
vi.mock("next/navigation", () => ({ notFound, redirect: vi.fn() }));
vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }) }));
vi.mock("@/features/projects/load-projects", () => ({ loadProjects }));
vi.mock("@/features/projects/project-view", () => ({ ProjectView: () => null }));

import ProjectPage from "./page";

// The page wraps its data in Suspense; call the inner server component directly
function renderPage(id: string) {
  const { children } = (ProjectPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) }) as ReactElement<{ children: ReactElement }>).props;
  return (children.type as (p: unknown) => Promise<unknown>)(children.props);
}

it("a missing or deleted project is a 404, an existing one opens", async () => {
  loadProjects.mockResolvedValueOnce({ projects: [] });
  await expect(renderPage("brak")).rejects.toThrow("NEXT_NOT_FOUND");
  loadProjects.mockResolvedValueOnce({ projects: [{}] });
  await expect(renderPage("p1")).resolves.toBeTruthy();
  expect(loadProjects).toHaveBeenLastCalledWith(expect.anything(), "u1", "p1");
});
