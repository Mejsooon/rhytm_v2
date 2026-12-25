import { beforeEach, describe, expect, it, vi } from "vitest";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const createServerClient = vi.fn((..._args: unknown[]) => ({}));
let userAgent: string | null = null;
let authorization: string | null = null;
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const createTokenClient = vi.fn((..._args: unknown[]) => "token client");

vi.mock("@supabase/ssr", () => ({
  createServerClient: (...args: unknown[]) =>
    (createServerClient as (...a: unknown[]) => unknown)(...args),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ getAll: () => [], set: () => {} }),
  headers: async () => ({
    get: (name: string) => ({ "user-agent": userAgent, authorization })[name] ?? null,
  }),
}));

vi.mock("./token-client", () => ({ createTokenClient: (...args: unknown[]) => createTokenClient(...args) }));

import { createClient } from "./server";

describe("createClient (server)", () => {
  beforeEach(() => {
    createServerClient.mockClear();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "klucz";
  });

  it("passes the browser's user-agent to Supabase (the session in auth.sessions)", async () => {
    userAgent = "Mozilla/5.0 (iPhone) Safari/604.1";
    await createClient();
    const options = createServerClient.mock.calls[0][2] as {
      global?: { headers?: Record<string, string> };
    };
    expect(options.global?.headers?.["User-Agent"]).toBe(userAgent);
  });

  it("sets no user-agent of its own without the header", async () => {
    userAgent = null;
    await createClient();
    const options = createServerClient.mock.calls[0][2] as {
      global?: unknown;
    };
    expect(options.global).toBeUndefined();
  });

  it("with a token from the phone it leaves cookies aside", async () => {
    userAgent = "rhytm";
    authorization = "Bearer abc";
    expect(await createClient()).toBe("token client");
    expect(createTokenClient).toHaveBeenCalledWith("abc", "rhytm");
    expect(createServerClient).not.toHaveBeenCalled();
    authorization = null;
  });
});
