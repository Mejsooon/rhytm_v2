import { expect, it } from "vitest";

import { sessionCookieOptions } from "./session-cookie";

it("krótka sesja zdejmuje termin ciasteczka, ale kasowanie (maxAge 0) zostaje", () => {
  const dlugie = { path: "/", maxAge: 34_560_000 };
  expect(sessionCookieOptions(dlugie, false)).toEqual(dlugie);
  expect(sessionCookieOptions(dlugie, true)).toEqual({ path: "/" });
  expect(sessionCookieOptions({ path: "/", maxAge: 0 }, true)).toEqual({ path: "/", maxAge: 0 });
});
