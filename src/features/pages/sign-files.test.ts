import { expect, it, vi } from "vitest";

const { from, createSignedUrls } = vi.hoisted(() => ({ from: vi.fn(), createSignedUrls: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ storage: { from } }) }));

import { signFiles } from "./sign-files";

it("hour-long addresses from the given bucket, without missing files; a storage error is passed on", async () => {
  from.mockReturnValue({ createSignedUrls });
  createSignedUrls.mockResolvedValue({ data: [{ path: "u/a.png", signedUrl: "https://s/a" }, { path: "u/b.png", signedUrl: "", error: "brak" }], error: null });
  expect(await signFiles("page-images", ["u/a.png", "u/b.png"])).toEqual({ "u/a.png": "https://s/a" });
  expect(from).toHaveBeenCalledWith("page-images");
  expect(createSignedUrls).toHaveBeenCalledWith(["u/a.png", "u/b.png"], 3600);
  createSignedUrls.mockResolvedValue({ data: null, error: new Error("sieć") });
  await expect(signFiles("page-icons", ["u/a.png"])).rejects.toThrow("sieć");
});
