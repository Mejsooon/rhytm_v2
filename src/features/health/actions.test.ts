import { beforeEach, expect, it, vi } from "vitest";

const { getUser, update, result } = vi.hoisted(() => ({
  getUser: vi.fn(),
  update: vi.fn(),
  result: { value: { data: { onboarded_at: null } as { onboarded_at: string | null } | null, error: null as object | null } },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser },
    from: () => ({
      update: (row: object) => {
        update(row);
        return { eq: () => ({ select: () => ({ maybeSingle: async () => result.value }) }) };
      },
    }),
  }),
}));

import { confirmStart, setHealthConsent } from "./actions";

beforeEach(() => {
  update.mockReset();
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  result.value = { data: { onboarded_at: null }, error: null };
});

it("without the age nothing is saved", async () => {
  expect(await confirmStart({ isOldEnough: false, healthConsent: true })).toMatchObject({ ok: false });
  expect(update).not.toHaveBeenCalled();
});

it("a refusal is saved too and the account goes on", async () => {
  await expect(confirmStart({ isOldEnough: true, healthConsent: false })).rejects.toThrow("redirect:/onboarding");
  expect(update).toHaveBeenCalledWith({ age_confirmed_at: expect.any(String), health_consent: false, health_consent_version: 1 });
  result.value = { data: { onboarded_at: "2026-11-16T10:00:00Z" }, error: null };
  await expect(confirmStart({ isOldEnough: true, healthConsent: true })).rejects.toThrow("redirect:/dzis");
});

it("no row or an error is a failure, not a silent success", async () => {
  result.value = { data: null, error: null };
  expect(await setHealthConsent(false)).toMatchObject({ ok: false });
  expect(await confirmStart({ isOldEnough: true, healthConsent: true })).toMatchObject({ ok: false });
});

it("signed out → sign-in", async () => {
  getUser.mockResolvedValue({ data: { user: null } });
  await expect(setHealthConsent(true)).rejects.toThrow("redirect:/logowanie");
});
