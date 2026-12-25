import { beforeEach, describe, expect, it, vi } from "vitest";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const createServerClient = vi.fn((..._args: unknown[]): unknown => ({}));
let userAgent: string | null = null;
let authorization: string | null = null;
let requestHeaders: { get: (name: string) => string | null };
const redirect = vi.hoisted(() => vi.fn((path: string): never => { throw new Error(`redirect ${path}`); }));
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const createTokenClient = vi.fn((..._args: unknown[]) => "token client");

vi.mock("@supabase/ssr", () => ({
  createServerClient: (...args: unknown[]) =>
    (createServerClient as (...a: unknown[]) => unknown)(...args),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ getAll: () => [], set: () => {} }),
  headers: async () => requestHeaders,
}));
vi.mock("next/navigation", () => ({ redirect }));

vi.mock("./token-client", () => ({ createTokenClient: (...args: unknown[]) => createTokenClient(...args) }));

import { createClient } from "./server";

const setHeaders = (more: Record<string, string> = {}) => {
  requestHeaders = { get: (name) => ({ "user-agent": userAgent, authorization, ...more })[name] ?? null };
};

describe("createClient (server)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authorization = null;
    setHeaders();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "klucz";
  });

  it("passes the browser's user-agent to Supabase (the session in auth.sessions)", async () => {
    userAgent = "Mozilla/5.0 (iPhone) Safari/604.1";
    setHeaders();
    await createClient();
    const options = createServerClient.mock.calls[0][2] as {
      global?: { headers?: Record<string, string> };
    };
    expect(options.global?.headers?.["User-Agent"]).toBe(userAgent);
  });

  it("sets no user-agent of its own without the header", async () => {
    userAgent = null;
    setHeaders();
    await createClient();
    const options = createServerClient.mock.calls[0][2] as {
      global?: unknown;
    };
    expect(options.global).toBeUndefined();
  });

  it("with a token from the phone it leaves cookies aside", async () => {
    userAgent = "rhytm";
    setHeaders();
    authorization = "Bearer abc";
    setHeaders();
    expect(await createClient()).toBe("token client");
    expect(createTokenClient).toHaveBeenCalledWith("abc", "rhytm");
    expect(createServerClient).not.toHaveBeenCalled();
  });

  describe("account state", () => {
    const profile = { onboarded_at: "2026-12-01", deletion_requested_at: null as string | null, age_confirmed_at: "2026-12-01" as string | null };
    const maybeSingle = vi.fn();
    const signIn = (changes: Partial<typeof profile>, user: object | null = { id: "u1" }, error: object | null = null) => {
      maybeSingle.mockResolvedValue({ data: { ...profile, ...changes }, error: null });
      createServerClient.mockReturnValue({ auth: { getUser: async () => ({ data: { user }, error }) }, from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }) });
    };
    const ACTIONS: Record<string, string>[] = [{ "next-action": "a1" }, { "content-type": "multipart/form-data; boundary=x" }];

    it.each(ACTIONS)("a Server Action does not run before the age is confirmed (%o)", async (more) => {
      setHeaders(more);
      signIn({ age_confirmed_at: null });
      await expect(createClient()).rejects.toThrow("redirect /zanim-zaczniesz");
    });

    it.each(ACTIONS)("a Server Action does not run for an account marked for deletion (%o)", async (more) => {
      setHeaders(more);
      signIn({ deletion_requested_at: "2026-12-20", age_confirmed_at: null });
      await expect(createClient()).rejects.toThrow("redirect /konto-usuniete");
    });

    it("lets an active account and a signed-out guest through, asking once per request", async () => {
      setHeaders({ "next-action": "a1" });
      signIn({});
      await createClient();
      await createClient();
      expect(maybeSingle).toHaveBeenCalledTimes(1);
      setHeaders({ "next-action": "a1" });
      signIn({}, null);
      await createClient();
      expect(maybeSingle).toHaveBeenCalledTimes(1);
    });

    it("a closed answer belongs to its own request", async () => {
      setHeaders({ "next-action": "a1" });
      signIn({ deletion_requested_at: "2026-12-20" });
      await expect(createClient()).rejects.toThrow("redirect /konto-usuniete");
      setHeaders({ "next-action": "a1" });
      signIn({});
      await expect(createClient()).resolves.toBeDefined();
    });

    it("no action runs while the account cannot be read", async () => {
      setHeaders({ "next-action": "a1" });
      signIn({});
      maybeSingle.mockResolvedValue({ data: null, error: { message: "timeout" } });
      await expect(createClient()).rejects.toThrow("Account state unknown");
      setHeaders({ "next-action": "a1" });
      signIn({}, null, { status: 503 });
      await expect(createClient()).rejects.toThrow("Account state unknown");
      setHeaders({ "next-action": "a1" });
      signIn({}, null, { status: 403 });
      await expect(createClient()).resolves.toBeDefined();
    });

    it("anyState serves the actions that a closed account needs", async () => {
      setHeaders({ "next-action": "a1" });
      signIn({ deletion_requested_at: "2026-12-20" });
      await createClient({ anyState: true });
      expect(redirect).not.toHaveBeenCalled();
    });

    it("reading a page asks nothing, the proxy has checked it", async () => {
      signIn({ deletion_requested_at: "2026-12-20" });
      await createClient();
      expect(maybeSingle).not.toHaveBeenCalled();
    });
  });
});
