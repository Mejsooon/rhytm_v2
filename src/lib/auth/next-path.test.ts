import { describe, expect, it } from "vitest";
import { pathAfterLogin } from "./next-path";

describe("pathAfterLogin", () => {
  it("no profile → onboarding", () => {
    expect(pathAfterLogin(null)).toBe("/onboarding");
  });

  it("a profile without onboarded_at → onboarding", () => {
    expect(pathAfterLogin({ onboarded_at: null })).toBe("/onboarding");
  });

  it("onboarding finished → /dzis", () => {
    expect(pathAfterLogin({ onboarded_at: "2026-11-16T10:00:00Z" })).toBe(
      "/dzis",
    );
  });
  it("an account marked for deletion → /konto-usuniete (also without onboarding)", () => {
    expect(
      pathAfterLogin({
        onboarded_at: "2026-11-16T10:00:00Z",
        deletion_requested_at: "2026-11-24T10:00:00Z",
      }),
    ).toBe("/konto-usuniete");
    expect(
      pathAfterLogin({
        onboarded_at: null,
        deletion_requested_at: "2026-11-24T10:00:00Z",
      }),
    ).toBe("/konto-usuniete");
    expect(
      pathAfterLogin({
        onboarded_at: "2026-11-16T10:00:00Z",
        deletion_requested_at: null,
      }),
    ).toBe("/dzis");
  });
});
