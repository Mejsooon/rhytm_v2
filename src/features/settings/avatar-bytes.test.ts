import { expect, it, vi } from "vitest";

const { saveAvatar } = vi.hoisted(() => ({ saveAvatar: vi.fn(async (_path: string) => ({ ok: true })) }));
vi.mock("./actions", () => ({ saveAvatar }));

import { savePhotoBytes } from "./avatar-bytes";

const base64 = (start: string, size = 100) => Buffer.concat([Buffer.from(start, "hex"), Buffer.alloc(size)]).toString("base64");
const upload = vi.fn(async (..._args: unknown[]) => ({ error: null }));
const supabase = { storage: { from: () => ({ upload }) } } as never;

it.each([
  ["ffd8ff", "jpg", "image/jpeg"],
  ["89504e470d0a1a0a", "png", "image/png"],
])("saves %s in the folder of the user as %s", async (start, extension, contentType) => {
  expect(await savePhotoBytes(supabase, "u1", base64(start))).toEqual({ ok: true });
  const [path, , options] = upload.mock.lastCall!;
  expect(path).toMatch(new RegExp(`^u1/[0-9a-f-]{36}\\.${extension}$`));
  expect(options).toMatchObject({ contentType });
  expect(saveAvatar).toHaveBeenLastCalledWith(path);
});

it("refuses another kind of file and one that is too large", async () => {
  upload.mockClear();
  expect(await savePhotoBytes(supabase, "u1", Buffer.from("<svg onload=x>").toString("base64"))).toMatchObject({ ok: false });
  expect(await savePhotoBytes(supabase, "u1", base64("ffd8ff", 2 * 1024 * 1024))).toMatchObject({ ok: false });
  expect(upload).not.toHaveBeenCalled();
});
