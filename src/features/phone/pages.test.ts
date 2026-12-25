import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, expect, it, vi } from "vitest";

import type { Database } from "@/types/database";

vi.mock("server-only", () => ({}));
vi.mock("@/features/pages/load-pages", () => ({ loadPages: vi.fn() }));
vi.mock("@/features/pages/load-page", () => ({ loadPage: vi.fn(async () => null), loadRowContent: vi.fn(async () => null) }));
vi.mock("@/features/plan/load-plan", () => ({ loadPlan: vi.fn() }));

import { loadPhonePage, loadPhoneRow, photoPlace } from "./pages";

let found: { data: { id: string } | null; error: { message: string } | null };
const query = { select: () => query, eq: () => query, is: () => query, maybeSingle: async () => found };
const supabase = { from: () => query } as unknown as SupabaseClient<Database>;
beforeEach(() => {
  found = { data: null, error: null };
});

it("says that a page or a row is missing only when it really is", async () => {
  expect(await loadPhonePage(supabase, "p")).toBeNull();
  expect(await loadPhoneRow(supabase, "r")).toBeNull();
  found = { data: { id: "x" }, error: null };
  await expect(loadPhonePage(supabase, "p")).rejects.toThrow();
  await expect(loadPhoneRow(supabase, "r")).rejects.toThrow();
  found = { data: null, error: { message: "timeout" } };
  await expect(loadPhonePage(supabase, "p")).rejects.toThrow();
});

it("gives a place for a photo only in the folder of its owner", async () => {
  const createSignedUploadUrl = vi.fn(async (path: string) => ({ data: { signedUrl: `https://storage/${path}` }, error: null }));
  const storage = { storage: { from: () => ({ createSignedUploadUrl }) } } as unknown as SupabaseClient<Database>;
  const place = await photoPlace(storage, "owner", "image/webp");
  expect(place).toMatchObject({ ok: true, path: expect.stringMatching(/^owner\/[0-9a-f-]{36}\.webp$/) });
});
