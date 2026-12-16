import { expect, it, vi } from "vitest";

const { from, createSignedUrls } = vi.hoisted(() => ({ from: vi.fn(), createSignedUrls: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ storage: { from } }) }));

import { signFiles } from "./sign-files";

it("adresy na godzinę z podanego bucketu, bez plików, których nie ma; błąd magazynu leci dalej", async () => {
  from.mockReturnValue({ createSignedUrls });
  createSignedUrls.mockResolvedValue({ data: [{ path: "u/a.png", signedUrl: "https://s/a" }, { path: "u/b.png", signedUrl: "", error: "brak" }], error: null });
  expect(await signFiles("page-images", ["u/a.png", "u/b.png"])).toEqual({ "u/a.png": "https://s/a" });
  expect(from).toHaveBeenCalledWith("page-images");
  expect(createSignedUrls).toHaveBeenCalledWith(["u/a.png", "u/b.png"], 3600);
  createSignedUrls.mockResolvedValue({ data: null, error: new Error("sieć") });
  await expect(signFiles("page-icons", ["u/a.png"])).rejects.toThrow("sieć");
});
