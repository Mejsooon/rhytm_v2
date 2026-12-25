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

const jwt = (exp: number) => ["{}", JSON.stringify({ sub: "u1", exp }), "sign"].map((part) => Buffer.from(part).toString("base64url")).join(".");

it("signs out other sessions and changes the account as the owner of the token", async () => {
  const token = jwt(Date.now() / 1000 + 3600);
  const { auth } = createTokenClient(token, null);
  expect((await auth.signOut({ scope: "others" })).error).toBeNull();
  expect(sent().url).toContain("/logout?scope=others");
  expect(sent().headers.get("authorization")).toBe(`Bearer ${token}`);

  fetchMock.mockImplementation(async () => Response.json({ id: "u1" }));
  expect((await auth.updateUser({ password: "x" })).error).toBeNull();
  const [url, init] = fetchMock.mock.lastCall as [string, RequestInit];
  expect([String(url).split("/").at(-1), init.method, new Headers(init.headers).get("authorization")]).toEqual(["user", "PUT", `Bearer ${token}`]);
});

it("a failed sign-out is not a success", async () => {
  fetchMock.mockImplementation(async () => Response.json({}, { status: 500 }));
  expect((await createTokenClient("token-1", null).auth.signOut({ scope: "global" })).error).not.toBeNull();
});

it("an expired token changes nothing", async () => {
  fetchMock.mockImplementation(async () => Response.json({ code: "refresh_token_not_found" }, { status: 400 }));
  expect((await createTokenClient(jwt(1), null).auth.updateUser({ password: "x" })).error).not.toBeNull();
  expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit).method === "PUT")).toBe(false);
});
