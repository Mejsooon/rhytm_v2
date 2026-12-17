import { expect, it } from "vitest";

import pkg from "../../../package.json";
import { VERSION } from "./version";

it("the version in the help menu matches package.json", () => {
  expect(VERSION).toBe(pkg.version);
});
