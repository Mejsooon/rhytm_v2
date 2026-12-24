import { expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("@/features/health/actions", () => ({ confirmStart: vi.fn() }));
vi.mock("@/features/settings/account-actions", () => ({ restoreAccount: vi.fn() }));

import { PHONE_ACCOUNT_FUNCTIONS } from "./account-functions";
import { PHONE_FUNCTIONS } from "./functions";

// Installed apps call these for a long time. Adding a function or an optional field is fine; for anything else that
// changes this snapshot give the function a new name.
it("keeps the agreement with installed apps", () => {
  const describe = (args: unknown) => {
    const schema = z.toJSONSchema(args as z.ZodType, { io: "input" });
    delete schema.$schema;
    return JSON.stringify(schema);
  };
  const list = [
    ...Object.entries(PHONE_FUNCTIONS).map(([name, { stages, args }]) => [name, stages.join(" "), describe(args)]),
    ...Object.entries(PHONE_ACCOUNT_FUNCTIONS).map(([name, { args }]) => [name, "without a token", describe(args)]),
  ];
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
      [
        "restoreAccount",
        "deleting",
        "{"type":"array","prefixItems":[],"items":false,"maxItems":0}",
      ],
      [
        "signIn",
        "without a token",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"email":{"type":"string"},"password":{"type":"string","minLength":1,"maxLength":1000},"captcha":{"type":"string","minLength":1,"maxLength":4096}},"required":["email","password","captcha"],"additionalProperties":false}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "signUp",
        "without a token",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"email":{"type":"string"},"password":{"type":"string","minLength":10,"maxLength":1000},"terms":{"type":"boolean","const":true},"captcha":{"type":"string","minLength":1,"maxLength":4096}},"required":["email","password","terms","captcha"],"additionalProperties":false}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "confirmCode",
        "without a token",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"email":{"type":"string"},"code":{"type":"string"},"password":{"type":"string","minLength":10,"maxLength":1000}},"required":["email","code","password"],"additionalProperties":false}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "sendCode",
        "without a token",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"email":{"type":"string"},"captcha":{"type":"string","minLength":1,"maxLength":4096}},"required":["email","captcha"],"additionalProperties":false}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "sendReset",
        "without a token",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"email":{"type":"string"},"captcha":{"type":"string","minLength":1,"maxLength":4096}},"required":["email","captcha"],"additionalProperties":false}],"items":false,"minItems":1,"maxItems":1}",
      ],
    ]
  `);
});
