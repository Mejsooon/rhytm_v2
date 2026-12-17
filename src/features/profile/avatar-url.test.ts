import { describe, expect, it, vi } from "vitest";

import { getAvatarUrl } from "./avatar-url";

function fakeClient(result: unknown) {
  const createSignedUrl = vi.fn().mockImplementation(async () => {
    if (result instanceof Error) throw result;
    return result;
  });
  const from = vi.fn().mockReturnValue({ createSignedUrl });
  return { supabase: { storage: { from } } as never, from, createSignedUrl };
}

describe("getAvatarUrl", () => {
  it("returns null without a path and sends no request", async () => {
    const client = fakeClient({ data: { signedUrl: "x" }, error: null });
    expect(await getAvatarUrl(client.supabase, null)).toBeNull();
    expect(client.from).not.toHaveBeenCalled();
  });

  it("signs the address for an hour in the avatars bucket", async () => {
    const client = fakeClient({ data: { signedUrl: "https://x/y" }, error: null });
    expect(await getAvatarUrl(client.supabase, "u1/avatar.png")).toBe("https://x/y");
    expect(client.from).toHaveBeenCalledWith("avatars");
    expect(client.createSignedUrl).toHaveBeenCalledWith("u1/avatar.png", 3600);
  });

  it("returns null on an error or an exception", async () => {
    expect(
      await getAvatarUrl(
        fakeClient({ data: null, error: { message: "x" } }).supabase,
        "u1/avatar.png",
      ),
    ).toBeNull();
    expect(
      await getAvatarUrl(fakeClient(new Error("sieć")).supabase, "u1/avatar.png"),
    ).toBeNull();
  });
});
