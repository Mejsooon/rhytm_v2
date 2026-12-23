import { describe, expect, it } from "vitest";

import { desktopLink } from "./desktop-link";

describe("desktopLink", () => {
  it("passes the code to the app", () => {
    expect(desktopLink("3f2b8c1e-0d4a-4c55-9b1e-aa00bb11cc22")).toBe("rhytm://auth/callback?code=3f2b8c1e-0d4a-4c55-9b1e-aa00bb11cc22");
  });

  it.each([undefined, "", "a&b=c", "a b", "a\"--flag", "x".repeat(129), ["a", "b"]])("rejects %j", (code) => {
    expect(desktopLink(code)).toBeNull();
  });
});
