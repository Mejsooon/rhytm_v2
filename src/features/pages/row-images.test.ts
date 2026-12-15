import { beforeEach, expect, it, vi } from "vitest";

const { upload, getSession } = vi.hoisted(() => ({ upload: vi.fn(), getSession: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { getSession }, storage: { from: () => ({ upload }) } }) }));

import { rowImageError, uploadRowImage } from "./row-images";

const plik = (type: string, size = 10) => {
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

it("odrzuca nie-zdjęcia, SVG i pliki ponad 5 MB", async () => {
  expect(rowImageError(plik("application/pdf"))).toBe("Tu dodasz tylko zdjęcie.");
  expect(rowImageError(plik("image/svg+xml"))).toBe("Zdjęcie musi być w formacie PNG, JPG, WebP albo GIF.");
  expect(rowImageError(plik("image/png", 7.2 * MB))).toBe("Zdjęcie ma 7,2 MB, a limit to 5 MB.");
  expect(rowImageError(plik("image/png", 5 * MB + 1))).toBe("Zdjęcie ma 5,1 MB, a limit to 5 MB.");
  expect(rowImageError(plik("image/gif", 5 * MB))).toBeNull();
  expect((await uploadRowImage(plik("image/svg+xml"))).ok).toBe(false);
  expect(upload).not.toHaveBeenCalled();
});

it("wysyła do folderu użytkownika pod losową nazwą; bez sesji i przy błędzie oddaje komunikat", async () => {
  const w = await uploadRowImage(plik("image/jpeg"));
  expect(w.ok && w.path).toMatch(/^u1\/[0-9a-f-]{36}\.jpg$/);
  upload.mockResolvedValue({ error: { message: "x" } });
  expect((await uploadRowImage(plik("image/jpeg"))).ok).toBe(false);
  getSession.mockResolvedValue({ data: { session: null } });
  expect((await uploadRowImage(plik("image/jpeg"))).ok).toBe(false);
});
