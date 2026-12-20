import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { refOf } from "./ref";

describe("refOf", () => {
  it("is the first 8 characters of the id after a hash", () => {
    expect(refOf("0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d")).toBe("#0a1b2c3d");
  });

  it("client screens do not import the actions, whose graph reaches server-only code", () => {
    for (const file of ["calendar/time-grid.tsx", "today/day-flow.tsx", "projects/project-ask.ts"]) {
      expect(readFileSync(`src/features/${file}`, "utf8"), file).not.toMatch(/from "[^"]*app-actions/);
    }
  });
});
