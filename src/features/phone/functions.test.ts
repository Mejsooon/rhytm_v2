import { expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("@/features/health/actions", () => ({ confirmStart: vi.fn() }));

import { PHONE_FUNCTIONS } from "./functions";

// Installed apps call these for a long time. Adding a function or an optional field is fine; for anything else that
// changes this snapshot give the function a new name.
it("keeps the agreement with installed apps", () => {
  const list = Object.entries(PHONE_FUNCTIONS).map(([name, { stages, args }]) => {
    const schema = z.toJSONSchema(args as z.ZodType, { io: "input" });
    delete schema.$schema;
    return [name, stages.join(" "), JSON.stringify(schema)];
  });
  expect(list).toMatchInlineSnapshot(`
    [
      [
        "accountState",
        "start onboarding deleting active",
        "{"type":"array","prefixItems":[],"items":false,"maxItems":0}",
      ],
      [
        "confirmStart",
        "start",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"isOldEnough":{"type":"boolean"},"healthConsent":{"type":"boolean"}},"required":["isOldEnough","healthConsent"],"additionalProperties":false}],"items":false,"minItems":1,"maxItems":1}",
      ],
    ]
  `);
});
