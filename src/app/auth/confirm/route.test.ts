import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { verifyOtp } = vi.hoisted(() => ({ verifyOtp: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { verifyOtp } }),
}));

import { resetMarkerMatches } from "@/lib/auth/recovery";

import { GET } from "./route";

function request(query: string) {
  return new NextRequest(`http://localhost:3000/auth/confirm${query}`);
}

function target(res: Response) {
  const location = res.headers.get("location");
  if (!location) throw new Error("no location header");
  const url = new URL(location);
  return url.pathname + url.search;
}

describe("GET /auth/confirm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("RECOVERY_COOKIE_SECRET", "sekret-testowy");
    verifyOtp.mockResolvedValue({
      data: { user: { id: "u1" }, session: {} },
      error: null,
    });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("signup → verifyOtp and 307 to /potwierdzono", async () => {
    const res = await GET(request("?token_hash=abc&type=signup"));
    expect(verifyOtp).toHaveBeenCalledWith({
      type: "signup",
      token_hash: "abc",
    });
    expect(res.status).toBe(307);
    expect(target(res)).toBe("/potwierdzono");
  });

  it("email → /potwierdzono", async () => {
    const res = await GET(request("?token_hash=abc&type=email"));
    expect(target(res)).toBe("/potwierdzono");
  });

  it("recovery → /nowe-haslo", async () => {
    const res = await GET(request("?token_hash=abc&type=recovery"));
    expect(res.status).toBe(307);
    expect(target(res)).toBe("/nowe-haslo");
  });

  it("email_change → verifyOtp and `/ustawienia/konto?email=potwierdzono`", async () => {
    const res = await GET(request("?token_hash=abc&type=email_change"));
    expect(verifyOtp).toHaveBeenCalledWith({
      type: "email_change",
      token_hash: "abc",
    });
    expect(res.status).toBe(307);
    expect(target(res)).toBe("/ustawienia/konto?email=potwierdzono");
  });

  it("email_change with a verifyOtp error → /link-wygasl?type=signup", async () => {
    verifyOtp.mockResolvedValue({ error: { message: "expired" } });
    const res = await GET(request("?token_hash=abc&type=email_change"));
    expect(target(res)).toBe("/link-wygasl?type=signup");
  });

  it("recovery: signed rhytm_recovery cookie for the user from verifyOtp (httpOnly, lax, /, 900 s)", async () => {
    const res = await GET(request("?token_hash=abc&type=recovery"));
    const value = res.cookies.get("rhytm_recovery")?.value;
    expect(resetMarkerMatches(value, "u1")).toBe(true);
    expect(resetMarkerMatches(value, "u2")).toBe(false);
    const header = res.headers.get("set-cookie") ?? "";
    expect(header).toMatch(/HttpOnly/i);
    expect(header).toMatch(/SameSite=lax/i);
    expect(header).toMatch(/Path=\//i);
    expect(header).toMatch(/Max-Age=900/i);
  });

  it("no cookie for signup, after a recovery error or without a user in the result", async () => {
    const ok = await GET(request("?token_hash=abc&type=signup"));
    expect(ok.cookies.get("rhytm_recovery")).toBeUndefined();
    verifyOtp.mockResolvedValue({
      data: { user: null, session: null },
      error: { message: "expired" },
    });
    const failed = await GET(request("?token_hash=abc&type=recovery"));
    expect(failed.cookies.get("rhytm_recovery")).toBeUndefined();
    verifyOtp.mockResolvedValue({
      data: { user: null, session: null },
      error: null,
    });
    const withoutUser = await GET(request("?token_hash=abc&type=recovery"));
    expect(withoutUser.cookies.get("rhytm_recovery")).toBeUndefined();
    expect(target(withoutUser)).toBe("/link-wygasl?type=recovery");
  });

  it("verifyOtp error → /link-wygasl?type=signup", async () => {
    verifyOtp.mockResolvedValue({ error: { message: "Token has expired" } });
    const res = await GET(request("?token_hash=abc&type=signup"));
    expect(target(res)).toBe("/link-wygasl?type=signup");
  });

  it("an error during recovery keeps type=recovery", async () => {
    verifyOtp.mockResolvedValue({ error: { message: "expired" } });
    const res = await GET(request("?token_hash=abc&type=recovery"));
    expect(target(res)).toBe("/link-wygasl?type=recovery");
  });

  it("missing token_hash → /link-wygasl?type=signup, without calling Supabase", async () => {
    const res = await GET(request("?type=signup"));
    expect(target(res)).toBe("/link-wygasl?type=signup");
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("an unknown type reaches neither the redirect nor verifyOtp", async () => {
    const res = await GET(request("?token_hash=abc&type=https://zlosliwy.pl"));
    expect(target(res)).toBe("/link-wygasl?type=signup");
    expect(verifyOtp).not.toHaveBeenCalled();
  });
});
