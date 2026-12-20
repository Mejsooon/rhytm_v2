import { expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));

import { APP_MODULES } from ".";

it("no two modules have an action of the same name, and every signature starts with its name", () => {
  const all = Object.values(APP_MODULES).flatMap(({ actions }) => Object.entries(actions));
  expect(all.length).toBeGreaterThan(7);
  expect(new Set(all.map(([name]) => name)).size).toBe(all.length);
  expect(all.filter(([name, { signature }]) => !signature.startsWith(`${name} `)).map(([name]) => name)).toEqual([]);
});
