import { describe, expect, it } from "vitest";

import { resolveRoute } from "./route-guard";

const loggedOut = { isLoggedIn: false, isOnboarded: false };
const notOnboarded = { isLoggedIn: true, isOnboarded: false };
const solid = { isLoggedIn: true, isOnboarded: true };

describe("resolveRoute", () => {
  it("logged out on a protected route → /logowanie", () => {
    expect(resolveRoute({ pathname: "/dzis", ...loggedOut })).toEqual({
      redirect: "/logowanie",
    });
  });

  it("logged in on an account screen → /dzis or /onboarding", () => {
    expect(resolveRoute({ pathname: "/logowanie", ...solid })).toEqual({
      redirect: "/dzis",
    });
    expect(
      resolveRoute({ pathname: "/rejestracja", ...notOnboarded }),
    ).toEqual({ redirect: "/onboarding" });
    expect(resolveRoute({ pathname: "/reset-hasla", ...solid })).toEqual({
      redirect: "/dzis",
    });
  });

  it("logged out on an account screen → let through", () => {
    expect(resolveRoute({ pathname: "/logowanie", ...loggedOut })).toBeNull();
  });

  it("logged in without onboarding on a protected route → /onboarding", () => {
    expect(resolveRoute({ pathname: "/kalendarz", ...notOnboarded })).toEqual(
      { redirect: "/onboarding" },
    );
  });

  it("logged in with onboarding on a protected route → let through", () => {
    expect(resolveRoute({ pathname: "/kalendarz", ...solid })).toBeNull();
  });

  it("/onboarding needs a login, finished → /dzis", () => {
    expect(resolveRoute({ pathname: "/onboarding", ...solid })).toEqual({
      redirect: "/dzis",
    });
    expect(resolveRoute({ pathname: "/onboarding", ...loggedOut })).toEqual({
      redirect: "/logowanie",
    });
    expect(
      resolveRoute({ pathname: "/onboarding", ...notOnboarded }),
    ).toBeNull();
  });

  it("onboarding step: unfinished is let through, finished → /dzis, unfinished on /dzis → /onboarding", () => {
    expect(
      resolveRoute({ pathname: "/onboarding/3", ...notOnboarded }),
    ).toBeNull();
    expect(resolveRoute({ pathname: "/onboarding/3", ...solid })).toEqual({
      redirect: "/dzis",
    });
    expect(resolveRoute({ pathname: "/onboarding/3", ...loggedOut })).toEqual({
      redirect: "/logowanie",
    });
    expect(resolveRoute({ pathname: "/dzis", ...notOnboarded })).toEqual({
      redirect: "/onboarding",
    });
    // the prefix must be a whole segment
    expect(
      resolveRoute({ pathname: "/onboardingx", ...notOnboarded }),
    ).toEqual({ redirect: "/onboarding" });
  });

  it("public routes are open to everyone", () => {
    expect(resolveRoute({ pathname: "/nowe-haslo", ...solid })).toBeNull();
    expect(resolveRoute({ pathname: "/potwierdzono", ...solid })).toBeNull();
    expect(resolveRoute({ pathname: "/potwierdz", ...solid })).toBeNull();
    expect(
      resolveRoute({ pathname: "/link-wygasl", ...loggedOut }),
    ).toBeNull();
    expect(
      resolveRoute({ pathname: "/auth/confirm", ...loggedOut }),
    ).toBeNull();
    expect(resolveRoute({ pathname: "/regulamin", ...loggedOut })).toBeNull();
    expect(resolveRoute({ pathname: "/prywatnosc", ...solid })).toBeNull();
    expect(
      resolveRoute({ pathname: "/dev/kontrolki", ...loggedOut }),
    ).toBeNull();
  });

  it("a cron route without a session does not redirect (it checks the secret itself)", () => {
    expect(
      resolveRoute({ pathname: "/api/cron/powiadomienia", ...loggedOut }),
    ).toBeNull();
    expect(
      resolveRoute({ pathname: "/api/cron/powiadomienia", ...notOnboarded }),
    ).toBeNull();
    // Other API routes still need a session
    expect(
      resolveRoute({ pathname: "/api/eksport", ...loggedOut }),
    ).toEqual({ redirect: "/logowanie" });
  });

  it("static assets are always let through", () => {
    expect(
      resolveRoute({ pathname: "/manifest.webmanifest", ...loggedOut }),
    ).toBeNull();
    expect(
      resolveRoute({ pathname: "/icons/icon-192.png", ...loggedOut }),
    ).toBeNull();
    expect(resolveRoute({ pathname: "/sw.js", ...loggedOut })).toBeNull();
    expect(
      resolveRoute({ pathname: "/_next/static/a.js", ...loggedOut }),
    ).toBeNull();
  });

  it("unknown onboarding state (profile query error) → no redirects that depend on onboarding", () => {
    const unknownState = { isLoggedIn: true, isOnboarded: null };
    expect(resolveRoute({ pathname: "/dzis", ...unknownState })).toBeNull();
    expect(resolveRoute({ pathname: "/onboarding", ...unknownState })).toBeNull();
    // Account screens and the home page still need a target, so the app
    expect(resolveRoute({ pathname: "/logowanie", ...unknownState })).toEqual({
      redirect: "/dzis",
    });
    expect(resolveRoute({ pathname: "/", ...unknownState })).toEqual({
      redirect: "/dzis",
    });
  });

  it("the home page redirects", () => {
    expect(resolveRoute({ pathname: "/", ...solid })).toEqual({
      redirect: "/dzis",
    });
    expect(resolveRoute({ pathname: "/", ...loggedOut })).toEqual({
      redirect: "/logowanie",
    });
    expect(resolveRoute({ pathname: "/", ...notOnboarded })).toEqual({
      redirect: "/onboarding",
    });
  });
  describe("account marked for deletion", () => {
    const deleting = {
      ...solid,
      deletionRequestedAt: "2026-11-24T10:00:00Z",
    };

    it("logged in with a date → /konto-usuniete from the app, the home page, account screens and onboarding", () => {
      for (const pathname of [
        "/dzis",
        "/ustawienia/ogolne",
        "/",
        "/logowanie",
        "/onboarding",
        "/onboarding/2",
        "/api/inne",
      ]) {
        expect(resolveRoute({ pathname, ...deleting })).toEqual({
          redirect: "/konto-usuniete",
        });
      }
      // Also without finished onboarding
      expect(
        resolveRoute({
          pathname: "/onboarding",
          ...notOnboarded,
          deletionRequestedAt: "2026-11-24T10:00:00Z",
        }),
      ).toEqual({ redirect: "/konto-usuniete" });
    });

    it("the restore screen, the export and public routes are let through", () => {
      for (const pathname of [
        "/konto-usuniete",
        "/api/eksport",
        "/auth/confirm",
        "/regulamin",
        "/icons/icon-192.png",
      ]) {
        expect(resolveRoute({ pathname, ...deleting })).toBeNull();
      }
    });

    it("/konto-usuniete without a date → the default route, logged out → /logowanie", () => {
      expect(
        resolveRoute({ pathname: "/konto-usuniete", ...solid }),
      ).toEqual({ redirect: "/dzis" });
      expect(
        resolveRoute({
          pathname: "/konto-usuniete",
          ...solid,
          deletionRequestedAt: null,
        }),
      ).toEqual({ redirect: "/dzis" });
      expect(
        resolveRoute({ pathname: "/konto-usuniete", ...notOnboarded }),
      ).toEqual({ redirect: "/onboarding" });
      expect(
        resolveRoute({ pathname: "/konto-usuniete", ...loggedOut }),
      ).toEqual({ redirect: "/logowanie" });
      // A date without a session does not matter
      expect(
        resolveRoute({
          pathname: "/dzis",
          ...loggedOut,
          deletionRequestedAt: "2026-11-24T10:00:00Z",
        }),
      ).toEqual({ redirect: "/logowanie" });
    });
  });

  it("the screen with the age and the consent comes before the app and onboarding", () => {
    for (const account of [solid, notOnboarded]) {
      for (const pathname of ["/", "/dzis", "/onboarding", "/logowanie", "/ustawienia/konto"])
        expect(resolveRoute({ pathname, ...account, needsStart: true })).toEqual({ redirect: "/zanim-zaczniesz" });
      for (const pathname of ["/zanim-zaczniesz", "/api/eksport", "/prywatnosc"]) expect(resolveRoute({ pathname, ...account, needsStart: true })).toBeNull();
    }
  });

  it("after it, or signed out, the screen is closed; an account being deleted goes to its own screen", () => {
    expect(resolveRoute({ pathname: "/zanim-zaczniesz", ...solid })).toEqual({ redirect: "/dzis" });
    expect(resolveRoute({ pathname: "/zanim-zaczniesz", ...notOnboarded })).toEqual({ redirect: "/onboarding" });
    expect(resolveRoute({ pathname: "/zanim-zaczniesz", ...loggedOut })).toEqual({ redirect: "/logowanie" });
    expect(resolveRoute({ pathname: "/dzis", ...solid, needsStart: true, deletionRequestedAt: "2026-11-24T10:00:00Z" })).toEqual({ redirect: "/konto-usuniete" });
  });
});
