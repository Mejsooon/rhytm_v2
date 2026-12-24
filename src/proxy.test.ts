import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { updateSession, maybeSingle, select } = vi.hoisted(() => ({
  updateSession: vi.fn(),
  maybeSingle: vi.fn(),
  select: vi.fn(),
}));

const checkPhone = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/proxy-session", () => ({ updateSession }));
vi.mock("@/features/phone/check-phone", async (original) => ({ ...(await original<object>()), checkPhone }));

import { config, proxy } from "./proxy";

// Response from updateSession: the session cookie and no-cache headers from Supabase
function sessionResponse() {
  const response = NextResponse.next();
  response.cookies.set("sb-token", "nowy");
  response.headers.set(
    "Cache-Control",
    "private, no-cache, no-store, must-revalidate, max-age=0",
  );
  response.headers.set("Expires", "0");
  response.headers.set("Pragma", "no-cache");
  return response;
}

function signedIn() {
  const response = sessionResponse();
  updateSession.mockResolvedValue({
    response,
    user: { id: "u1" },
    supabase: {
      from: () => ({
        select: (columns: string) => {
          select(columns);
          return { eq: () => ({ maybeSingle }) };
        },
      }),
    },
  });
  return response;
}

describe("proxy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://localhost:54321";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "klucz";
  });

  it("profile query error → lets /dzis and /onboarding through (no bouncing between them)", async () => {
    const response = signedIn();
    maybeSingle.mockResolvedValue({
      data: null,
      error: { message: "timeout" },
    });
    expect(await proxy(new NextRequest("http://localhost:3000/dzis"))).toBe(
      response,
    );
    expect(
      await proxy(new NextRequest("http://localhost:3000/onboarding")),
    ).toBe(response);
  });

  it("profile without onboarding → /onboarding", async () => {
    signedIn();
    maybeSingle.mockResolvedValue({
      data: { onboarded_at: null },
      error: null,
    });
    const res = await proxy(new NextRequest("http://localhost:3000/dzis"));
    expect(new URL(res.headers.get("location")!).pathname).toBe("/onboarding");
  });

  it("a redirect carries the session cookies and no-cache headers from updateSession", async () => {
    signedIn();
    maybeSingle.mockResolvedValue({
      data: { onboarded_at: "2026-11-16T10:00:00Z" },
      error: null,
    });
    const res = await proxy(new NextRequest("http://localhost:3000/logowanie"));
    expect(new URL(res.headers.get("location")!).pathname).toBe("/dzis");
    expect(res.cookies.get("sb-token")?.value).toBe("nowy");
    expect(res.headers.get("cache-control")).toBe(
      "private, no-cache, no-store, must-revalidate, max-age=0",
    );
    expect(res.headers.get("expires")).toBe("0");
    expect(res.headers.get("pragma")).toBe("no-cache");
  });
  it("account marked for deletion → /konto-usuniete", async () => {
    signedIn();
    maybeSingle.mockResolvedValue({
      data: {
        onboarded_at: "2026-11-16T10:00:00Z",
        deletion_requested_at: "2026-11-24T10:00:00Z",
      },
      error: null,
    });
    const res = await proxy(new NextRequest("http://localhost:3000/dzis"));
    expect(new URL(res.headers.get("location")!).pathname).toBe(
      "/konto-usuniete",
    );
    expect(select).toHaveBeenCalledWith("onboarded_at, deletion_requested_at, age_confirmed_at");
    expect(select).toHaveBeenCalledTimes(1);
  });

  it("an account that has not confirmed the age → /zanim-zaczniesz", async () => {
    signedIn();
    maybeSingle.mockResolvedValue({
      data: { onboarded_at: "2026-11-16T10:00:00Z", deletion_requested_at: null, age_confirmed_at: null },
      error: null,
    });
    const res = await proxy(new NextRequest("http://localhost:3000/dzis"));
    expect(new URL(res.headers.get("location")!).pathname).toBe("/zanim-zaczniesz");
  });

  it("old database without the column (42703) → a second query without it, no redirect to /konto-usuniete", async () => {
    const response = signedIn();
    maybeSingle
      .mockResolvedValueOnce({
        data: null,
        error: { code: "42703", message: "column does not exist" },
      })
      .mockResolvedValueOnce({
        data: { onboarded_at: "2026-11-16T10:00:00Z" },
        error: null,
      });
    expect(await proxy(new NextRequest("http://localhost:3000/dzis"))).toBe(
      response,
    );
    expect(select).toHaveBeenNthCalledWith(
      1,
      "onboarded_at, deletion_requested_at, age_confirmed_at",
    );
    expect(select).toHaveBeenNthCalledWith(2, "onboarded_at");
  });

  it("old database: the second query finds no onboarding → /onboarding", async () => {
    signedIn();
    maybeSingle
      .mockResolvedValueOnce({ data: null, error: { code: "42703" } })
      .mockResolvedValueOnce({ data: { onboarded_at: null }, error: null });
    const res = await proxy(new NextRequest("http://localhost:3000/dzis"));
    expect(new URL(res.headers.get("location")!).pathname).toBe("/onboarding");
  });
});

describe("config.matcher", () => {
  // The matcher pattern as a regular expression (the same syntax as in path-to-regexp for this pattern)
  const pattern = new RegExp(`^${config.matcher[0]}$`);

  it("skips cron routes, the service worker and the manifest", () => {
    expect(pattern.test("/api/cron/powiadomienia")).toBe(false);
    expect(pattern.test("/sw.js")).toBe(false);
    expect(pattern.test("/manifest.webmanifest")).toBe(false);
  });

  it("covers app pages and other API routes", () => {
    expect(pattern.test("/dzis")).toBe(true);
    expect(pattern.test("/api/eksport")).toBe(true);
  });

  it("a token gets no way around the proxy, the cron secret does", () => {
    const matches = (url: string, headers = {}) => unstable_doesMiddlewareMatch({ config, nextConfig: {}, url, headers });
    const authorization = "Bearer token";
    for (const url of ["/icons/x", "/landscape/x", "/api/cron/x", "/sw.js"]) {
      expect(matches(url)).toBe(false);
      expect(matches(url, { authorization })).toBe(true);
    }
    for (const url of ["/api/cron/powiadomienia", "/api/cron/zdjecia"]) expect(matches(url, { authorization })).toBe(false);
    expect(matches("/dzis")).toBe(true);
  });
});

describe("proxy for the phone app", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://localhost:54321";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "klucz";
    checkPhone.mockResolvedValue({ userId: "u1", stage: "active", deletionRequestedAt: null });
  });

  async function send(path: string, headers: Record<string, string> = {}) {
    const response = await proxy(new NextRequest(`http://localhost:3000${path}`, { headers: { authorization: "Bearer token", "x-rhytm-version": "99.0.0", ...headers } }));
    const passed = response.headers.get("x-middleware-next") === "1";
    return passed ? "passed" : [response.status, (await response.json()).code];
  }

  it("a token does not touch the cookie session", async () => {
    expect(await send("/api/powiadomienia", { cookie: "sb-token=x" })).toBe("passed");
    expect(updateSession).not.toHaveBeenCalled();
  });

  it("an old or unknown version of the app is told to update", async () => {
    expect(await send("/api/telefon", { "x-rhytm-version": "0.0.1" })).toEqual([426, "version"]);
    expect(await send("/api/powiadomienia", { "x-rhytm-version": "" })).toEqual([426, "version"]);
  });

  it("/api/telefon checks the account itself, but never by a cookie", async () => {
    expect(await send("/api/telefon")).toBe("passed");
    expect(checkPhone).not.toHaveBeenCalled();
    expect(await send("/api/telefon", { authorization: "", cookie: "sb-token=x" })).toEqual([401, "session"]);
  });

  it("signing in needs no token and ignores the cookies of a browser", async () => {
    expect(await send("/api/telefon/konto", { authorization: "", cookie: "sb-token=x" })).toBe("passed");
    expect(updateSession).not.toHaveBeenCalled();
    expect(await send("/api/telefon/konto", { authorization: "", "x-rhytm-version": "" })).toEqual([426, "version"]);
  });

  it("pages, and the Server Actions on them, are closed for a token", async () => {
    expect(await send("/dzis")).toEqual([404, "missing"]);
    for (const path of ["/regulamin", "/icons/x", "/api/nie-ma", "/api/rozmowy/a/b", "/api/cron/x"]) expect(await send(path)).toEqual([404, "missing"]);
    for (const path of ["/api/rozmowy", "/api/rozmowy/a", "/api/eksport"]) expect(await send(path)).toBe("passed");
  });

  it.each(["session", "unavailable"] as const)("passes on the refusal %s", async (code) => {
    checkPhone.mockResolvedValue(code);
    expect(await send("/api/sejf")).toEqual([code === "session" ? 401 : 503, code]);
  });

  it("the export stays open for an account marked for deletion, the vault does not", async () => {
    checkPhone.mockResolvedValue({ userId: "u1", stage: "deleting", deletionRequestedAt: "2026-11-24T10:00:00Z" });
    expect(await send("/api/eksport")).toBe("passed");
    expect(await send("/api/sejf")).toEqual([403, "deleting"]);
    checkPhone.mockResolvedValue({ userId: "u1", stage: "start", deletionRequestedAt: null });
    expect(await send("/api/sejf")).toEqual([403, "start"]);
  });
});
