import { expect, it } from "vitest";

import { bearerToken } from "./bearer";

it.each([
  ["Bearer abc.def", "abc.def"],
  ["bearer abc", "abc"],
  [null, null],
  ["", null],
  ["Bearer ", null],
  ["Basic abc", null],
  ["Bearer a b", null],
])("reads the token from %j", (header, token) => {
  expect(bearerToken(header)).toBe(token);
});
