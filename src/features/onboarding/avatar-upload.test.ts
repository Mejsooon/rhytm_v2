import { beforeEach, describe, expect, it, vi } from "vitest";

const upload = vi.fn();
// A separate flag instead of throwing from vi.fn (vitest reports such an exception as a test error despite the catch)
const state = { fail: false };
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    storage: {
      from: () => ({
        upload: (...a: unknown[]) => {
          if (state.fail) throw new Error("net");
          return upload(...a);
        },
      }),
    },
  }),
}));

import { uploadAvatar, validateAvatarFile } from "./avatar-upload";

function fakeFile(size: number, type: string, name = "a") {
  const f = new File(["x"], name, { type });
  Object.defineProperty(f, "size", { value: size });
  return f;
}

const MB = 1024 * 1024;

describe("validateAvatarFile", () => {
  it("exactly 2 MB is OK", () => {
    expect(validateAvatarFile(fakeFile(2 * MB, "image/png"))).toBeNull();
  });
  it("2 MB + 1 B is a size error", () => {
    expect(validateAvatarFile(fakeFile(2 * MB + 1, "image/png"))).toBe(
      "Plik jest za duży (maks. 2 MB).",
    );
  });
  it("image/webp is OK", () => {
    expect(validateAvatarFile(fakeFile(1000, "image/webp"))).toBeNull();
  });
  it("gif is a format error", () => {
    expect(validateAvatarFile(fakeFile(1000, "image/gif"))).toBe(
      "Wybierz zdjęcie PNG, JPG albo WebP.",
    );
  });
});

describe("uploadAvatar", () => {
  beforeEach(() => {
    upload.mockReset();
    state.fail = false;
  });

  it.each([
    ["image/png", "png"],
    ["image/jpeg", "jpg"],
    ["image/webp", "webp"],
  ])("%s -> %s, a new random name each time", async (type, ext) => {
    upload.mockResolvedValue({ error: null });
    const f = fakeFile(10, type);
    const result = await uploadAvatar(f, "u1");
    const path = "path" in result ? result.path : "";
    expect(path).toMatch(new RegExp(`^u1/[0-9a-f-]{36}\\.${ext}$`));
    expect(upload).toHaveBeenCalledWith(path, f, { contentType: type });
    expect(await uploadAvatar(f, "u1")).not.toEqual(result);
  });

  it("a storage error gives a message", async () => {
    upload.mockResolvedValue({ error: { message: "boom" } });
    expect(await uploadAvatar(fakeFile(10, "image/png"), "u1")).toEqual({
      error: "Nie udało się wgrać zdjęcia.",
    });
  });

  it("an exception gives a message", async () => {
    state.fail = true;
    expect(await uploadAvatar(fakeFile(10, "image/png"), "u1")).toEqual({
      error: "Nie udało się wgrać zdjęcia.",
    });
  });
});
