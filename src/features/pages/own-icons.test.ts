import { expect, it, vi } from "vitest";

const { createSignedUrls, getUser } = vi.hoisted(() => ({ createSignedUrls: vi.fn(), getUser: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, storage: { from: () => ({ createSignedUrls }) } }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

import { signIcons } from "./icon-actions";
import { ownIconError } from "./own-icons";

const PATH = "a1000000-0000-4000-8000-000000000001/b1000000-0000-4000-8000-000000000001.png";

it("ownIconError: PNG, JPG, WebP i SVG do 1 MB", () => {
  for (const type of ["image/png", "image/jpeg", "image/webp", "image/svg+xml"]) expect(ownIconError(new File(["x"], "a", { type }))).toBeNull();
  expect(ownIconError(new File(["x"], "a.gif", { type: "image/gif" }))).toBe("Ten plik nie pasuje. Dodaj PNG, JPG, WebP albo SVG.");
  expect(ownIconError(new File(["x".repeat(1024 * 1024 + 1)], "a.png", { type: "image/png" }))).toBe("Plik ma ponad 1 MB. Wybierz mniejszy.");
});

it("signIcons: tylko zalogowany i tylko ścieżki ikon", async () => {
  getUser.mockResolvedValue({ data: { user: null } });
  await expect(signIcons([PATH])).rejects.toThrow("REDIRECT:/logowanie");
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  createSignedUrls.mockResolvedValue({ data: [{ path: PATH, signedUrl: "https://s/x" }, { path: null, signedUrl: "" }], error: null });
  expect(await signIcons([PATH])).toEqual({ ok: true, urls: { [PATH]: "https://s/x" } });
  createSignedUrls.mockClear();
  for (const zla of ["../x.png", `${PATH}/..`, PATH.replace(".png", ".svg")]) expect((await signIcons([zla])).ok).toBe(false);
  expect(createSignedUrls).not.toHaveBeenCalled();
});
