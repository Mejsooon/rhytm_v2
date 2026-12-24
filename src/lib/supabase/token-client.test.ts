import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { createTokenClient, SupabaseUnavailableError } from "./token-client";

const fetchMock = vi.fn();
beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "klucz";
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async () => Response.json([]));
});
afterEach(() => vi.unstubAllGlobals());

const sent = () => {
  const [url, init] = fetchMock.mock.lastCall as [string | URL, RequestInit];
  return { url: String(url), headers: new Headers(init.headers) };
};

it("queries and the user check go out as the owner of the token", async () => {
  const client = createTokenClient("token-1", "rhytm/0.1.0 (iPhone)");
  await client.from("tasks").select("id");
  expect(sent().headers.get("authorization")).toBe("Bearer token-1");
  expect(sent().headers.get("user-agent")).toBe("rhytm/0.1.0 (iPhone)");
  await client.auth.getUser();
  expect(sent().url).toContain("/auth/v1/user");
  expect(sent().headers.get("authorization")).toBe("Bearer token-1");
});

it.each([401, 403])("a refused token (%i) is a missing user", async (status) => {
  fetchMock.mockImplementation(async () => Response.json({ code: "bad_jwt", msg: "invalid JWT" }, { status }));
  expect((await createTokenClient("token-1", null).auth.getUser()).data.user).toBeNull();
});

it("an outage is not a missing user", async () => {
  const { auth } = createTokenClient("token-1", null);
  for (const status of [429, 500, 502]) {
    fetchMock.mockImplementation(async () => Response.json({}, { status }));
    await expect(auth.getUser()).rejects.toThrow(SupabaseUnavailableError);
  }
  fetchMock.mockRejectedValue(new TypeError("fetch failed"));
  await expect(auth.getUser()).rejects.toThrow(SupabaseUnavailableError);
});

it("cannot change the password or sign out without a full session", async () => {
  const { auth } = createTokenClient("token-1", null);
  expect((await auth.updateUser({ password: "x" })).error?.name).toBe("AuthSessionMissingError");
  expect((await auth.signOut({ scope: "others" })).error?.name).toBe("AuthSessionMissingError");
});
