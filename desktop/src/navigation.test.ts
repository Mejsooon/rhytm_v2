import { describe, expect, it } from "vitest";

import { externalUrl, isAppUrl, isSignInUrl, signInReturnPath } from "./navigation";

const APP = "https://rhytm.example";

describe("isAppUrl", () => {
  it("accepts any page of the app", () => {
    expect(isAppUrl("https://rhytm.example/dzis?widok=1#a", APP)).toBe(true);
  });

  it.each([
    "https://rhytm.example.evil.com/",
    "https://rhytm.example@evil.com/",
    "https://evil.com/https://rhytm.example/",
    "http://rhytm.example/",
    "https://rhytm.example:8443/",
    "file:///C:/rhytm.example",
    "blob:https://rhytm.example/123",
    "javascript:alert(1)",
    "not an address",
    "",
  ])("rejects %s", (url) => {
    expect(isAppUrl(url, APP)).toBe(false);
  });
});

describe("externalUrl", () => {
  it.each(["https://example.com/a?b=c", "http://example.com/", "mailto:a@example.com"])("lets %s out to the browser", (url) => {
    expect(externalUrl(url)).toBe(url);
  });

  it.each(["javascript:alert(1)", "file:///C:/Windows/System32/calc.exe", "ms-settings:privacy", "data:text/html,x", "\\\\server\\share", "about:blank", ""])("stops %s", (url) => {
    expect(externalUrl(url)).toBeNull();
  });
});

describe("isSignInUrl", () => {
  it("recognizes only the Supabase authorize address", () => {
    expect(isSignInUrl("https://abc.supabase.co/auth/v1/authorize?provider=google")).toBe(true);
    expect(isSignInUrl("https://abc.supabase.co/storage/v1/object/a.png")).toBe(false);
    expect(isSignInUrl("https://supabase.co.evil.com/auth/v1/authorize")).toBe(false);
    expect(isSignInUrl("search-ms://abc.supabase.co/auth/v1/authorize")).toBe(false);
    expect(isSignInUrl("file://abc.supabase.co/auth/v1/authorize")).toBe(false);
  });
});

describe("signInReturnPath", () => {
  it("builds the page address from the code", () => {
    expect(signInReturnPath("rhytm://auth/callback?code=3f2b-1")).toBe("/auth/callback?code=3f2b-1");
  });

  it.each([
    "rhytm://auth/callback",
    "rhytm://auth/callback?code=",
    "rhytm://auth/callback?code=a&next=/x",
    "rhytm://auth/callback?code=a#b",
    "rhytm://auth/callback?code=../x",
    "rhytm://auth/other?code=a",
    "rhytm://evil/callback?code=a",
    "https://auth/callback?code=a",
    "--flag",
  ])("rejects %s", (link) => {
    expect(signInReturnPath(link)).toBeNull();
  });
});
