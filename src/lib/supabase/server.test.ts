import { beforeEach, describe, expect, it, vi } from "vitest";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const createServerClient = vi.fn((..._args: unknown[]) => ({}));
let userAgent: string | null = null;

vi.mock("@supabase/ssr", () => ({
  createServerClient: (...args: unknown[]) =>
    (createServerClient as (...a: unknown[]) => unknown)(...args),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ getAll: () => [], set: () => {} }),
  headers: async () => ({
    get: (name: string) => (name === "user-agent" ? userAgent : null),
  }),
}));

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
});
