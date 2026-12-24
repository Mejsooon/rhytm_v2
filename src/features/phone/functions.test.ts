import { expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("@/features/health/actions", () => ({ confirmStart: vi.fn() }));
vi.mock("@/features/settings/account-actions", () => ({ restoreAccount: vi.fn() }));
vi.mock("@/features/habits/actions", () => ({ setHabitCheck: vi.fn(), setHabitProgress: vi.fn() }));
vi.mock("@/features/tasks/actions", () => ({ toggleTask: vi.fn() }));
vi.mock("@/features/today/status-actions", () => ({ setBlockStatus: vi.fn() }));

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
        "saveChange",
        "active",
        "{"type":"array","prefixItems":[{"oneOf":[{"type":"object","properties":{"kind":{"type":"string","const":"habit"},"habitId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"seen":{"minItems":1,"maxItems":10,"type":"array","items":{"type":"object","properties":{"done":{"type":"boolean"},"amount":{"anyOf":[{"type":"number","minimum":0,"maximum":100000},{"type":"null"}]}},"required":["done","amount"],"additionalProperties":false}},"target":{"type":"object","properties":{"done":{"type":"boolean"},"amount":{"anyOf":[{"type":"number","minimum":0,"maximum":100000},{"type":"null"}]}},"required":["done","amount"],"additionalProperties":false},"at":{"type":"string","format":"date-time","pattern":"^(?:(?:\\\\d\\\\d[2468][048]|\\\\d\\\\d[13579][26]|\\\\d\\\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\\\d|30)|(?:02)-(?:0[1-9]|1\\\\d|2[0-8])))T(?:(?:[01]\\\\d|2[0-3]):[0-5]\\\\d:[0-5]\\\\d(?:\\\\.\\\\d+)?(?:Z))$"}},"required":["kind","habitId","date","seen","target","at"],"additionalProperties":false},{"type":"object","properties":{"kind":{"type":"string","const":"task"},"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"seen":{"minItems":1,"maxItems":10,"type":"array","items":{"type":"object","properties":{"done":{"type":"boolean"}},"required":["done"],"additionalProperties":false}},"target":{"type":"object","properties":{"done":{"type":"boolean"}},"required":["done"],"additionalProperties":false},"at":{"type":"string","format":"date-time","pattern":"^(?:(?:\\\\d\\\\d[2468][048]|\\\\d\\\\d[13579][26]|\\\\d\\\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\\\d|30)|(?:02)-(?:0[1-9]|1\\\\d|2[0-8])))T(?:(?:[01]\\\\d|2[0-3]):[0-5]\\\\d:[0-5]\\\\d(?:\\\\.\\\\d+)?(?:Z))$"}},"required":["kind","id","seen","target","at"],"additionalProperties":false},{"type":"object","properties":{"kind":{"type":"string","const":"block"},"blockId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"seen":{"minItems":1,"maxItems":10,"type":"array","items":{"type":"object","properties":{"status":{"anyOf":[{"type":"string","enum":["done","partial","missed"]},{"type":"null"}]},"reason":{"anyOf":[{"type":"string","enum":["no_time","tired","unexpected","forgot"]},{"type":"null"}]}},"required":["status","reason"],"additionalProperties":false}},"target":{"type":"object","properties":{"status":{"anyOf":[{"type":"string","enum":["done","partial","missed"]},{"type":"null"}]},"reason":{"anyOf":[{"type":"string","enum":["no_time","tired","unexpected","forgot"]},{"type":"null"}]}},"required":["status","reason"],"additionalProperties":false},"at":{"type":"string","format":"date-time","pattern":"^(?:(?:\\\\d\\\\d[2468][048]|\\\\d\\\\d[13579][26]|\\\\d\\\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\\\d|30)|(?:02)-(?:0[1-9]|1\\\\d|2[0-8])))T(?:(?:[01]\\\\d|2[0-3]):[0-5]\\\\d:[0-5]\\\\d(?:\\\\.\\\\d+)?(?:Z))$"}},"required":["kind","blockId","date","seen","target","at"],"additionalProperties":false}]}],"items":false,"minItems":1,"maxItems":1}",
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
