import { expect, it } from "vitest";

import { sessionCookieOptions } from "./session-cookie";

it("a short session removes the cookie expiry, but deletion (maxAge 0) stays", () => {
  const long = { path: "/", maxAge: 34_560_000 };
  expect(sessionCookieOptions(long, false)).toEqual(long);
  expect(sessionCookieOptions(long, true)).toEqual({ path: "/" });
  expect(sessionCookieOptions({ path: "/", maxAge: 0 }, true)).toEqual({ path: "/", maxAge: 0 });
});
