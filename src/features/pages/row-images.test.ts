import { beforeEach, expect, it, vi } from "vitest";

const { upload, getSession } = vi.hoisted(() => ({ upload: vi.fn(), getSession: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { getSession }, storage: { from: () => ({ upload }) } }) }));

import { rowImageError, uploadRowImage } from "./row-images";

const file = (type: string, size = 10) => {
  const f = new File(["x"], "x", { type });
  Object.defineProperty(f, "size", { value: size });
  return f;
};
const MB = 1024 * 1024;

beforeEach(() => {
  vi.resetAllMocks();
  getSession.mockResolvedValue({ data: { session: { user: { id: "u1" } } } });
  upload.mockResolvedValue({ error: null });
});

it("rejects non-images, SVG and files over 5 MB", async () => {
  expect(rowImageError(file("application/pdf"))).toBe("Tu dodasz tylko zdjęcie.");
  expect(rowImageError(file("image/svg+xml"))).toBe("Zdjęcie musi być w formacie PNG, JPG, WebP albo GIF.");
  expect(rowImageError(file("image/png", 7.2 * MB))).toBe("Zdjęcie ma 7,2 MB, a limit to 5 MB.");
  expect(rowImageError(file("image/png", 5 * MB + 1))).toBe("Zdjęcie ma 5,1 MB, a limit to 5 MB.");
  expect(rowImageError(file("image/gif", 5 * MB))).toBeNull();
  expect((await uploadRowImage(file("image/svg+xml"))).ok).toBe(false);
  expect(upload).not.toHaveBeenCalled();
});

it("uploads to the user's folder under a random name; returns a message without a session and on error", async () => {
  const result = await uploadRowImage(file("image/jpeg"));
  expect(result.ok && result.path).toMatch(/^u1\/[0-9a-f-]{36}\.jpg$/);
  upload.mockResolvedValue({ error: { message: "x" } });
  expect((await uploadRowImage(file("image/jpeg"))).ok).toBe(false);
  getSession.mockResolvedValue({ data: { session: null } });
  expect((await uploadRowImage(file("image/jpeg"))).ok).toBe(false);
});
