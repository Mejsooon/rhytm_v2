import { expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("@/features/health/actions", () => ({ confirmStart: vi.fn() }));
vi.mock("@/features/settings/account-actions", () => ({ restoreAccount: vi.fn() }));
vi.mock("@/features/habits/actions", () => ({ setHabitCheck: vi.fn(), setHabitProgress: vi.fn() }));
vi.mock("@/features/tasks/actions", () => ({ toggleTask: vi.fn() }));
vi.mock("@/features/calendar/actions", () => ({}));
vi.mock("@/features/today/actions", () => ({}));
vi.mock("@/features/today/status-actions", () => ({}));
vi.mock("@/features/travel/actions", () => ({}));
vi.mock("./today", () => ({}));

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
        "today",
        "active",
        "{"type":"array","prefixItems":[],"items":false,"maxItems":0}",
      ],
      [
        "finishBlock",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"blockId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"status":{"type":"string","enum":["done","partial","missed"]},"rest":{"anyOf":[{"oneOf":[{"type":"object","properties":{"kind":{"type":"string","const":"move"},"to":{"type":"object","properties":{"blockId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"}},"required":["blockId","date"]}},"required":["kind","to"]},{"type":"object","properties":{"kind":{"type":"string","const":"delete"}},"required":["kind"]}]},{"type":"null"}]}},"required":["blockId","date","status","rest"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "undoFinishBlock",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"blockId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"undo":{"type":"object","properties":{"status":{"anyOf":[{"type":"object","properties":{"status":{"anyOf":[{"type":"string","enum":["done","partial","missed"]},{"type":"null"}]},"reason":{"anyOf":[{"type":"string","enum":["no_time","tired","unexpected","forgot"]},{"type":"null"}]},"decidedAt":{"anyOf":[{"type":"string","maxLength":40},{"type":"null"}]},"moves":{"type":"integer","minimum":0,"maximum":999},"movedAt":{"anyOf":[{"type":"string","maxLength":40},{"type":"null"}]}},"required":["status","decidedAt","moves","movedAt"]},{"type":"null"}]},"movedIds":{"maxItems":200,"type":"array","items":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}},"dueDate":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"deleted":{"maxItems":200,"type":"array","items":{"type":"object","properties":{"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"title":{"type":"string","minLength":1,"maxLength":200},"done":{"type":"boolean"},"done_at":{"anyOf":[{"type":"string","maxLength":40},{"type":"null"}]},"position":{"type":"integer","minimum":-9007199254740991,"maximum":9007199254740991},"due_date":{"anyOf":[{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},{"type":"null"}]},"project_task_id":{"anyOf":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"null"}]}},"required":["id","title","done","done_at","position","due_date"]}},"pinned":{"anyOf":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"null"}]}},"required":["status","movedIds","dueDate","deleted"]}},"required":["blockId","date","undo"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "extendOccurrence",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"blockId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"}},"required":["blockId","date"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "moveOccurrence",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"blockId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"to":{"type":"object","properties":{"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"startMin":{"type":"integer","minimum":0,"maximum":1439}},"required":["date","startMin"]},"scope":{"type":"string","enum":["all","rest"]}},"required":["blockId","date","to","scope"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "restoreOccurrence",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"blockId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"to":{"type":"object","properties":{"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"startMin":{"type":"integer","minimum":0,"maximum":1439},"durationMin":{"type":"integer","minimum":5,"maximum":1440}},"required":["date","startMin","durationMin"]},"status":{"anyOf":[{"type":"object","properties":{"status":{"anyOf":[{"type":"string","enum":["done","partial","missed"]},{"type":"null"}]},"reason":{"anyOf":[{"type":"string","enum":["no_time","tired","unexpected","forgot"]},{"type":"null"}]},"decidedAt":{"anyOf":[{"type":"string","maxLength":40},{"type":"null"}]},"moves":{"type":"integer","minimum":0,"maximum":999},"movedAt":{"anyOf":[{"type":"string","maxLength":40},{"type":"null"}]}},"required":["status","decidedAt","moves","movedAt"]},{"type":"null"}]}},"required":["blockId","date","to"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "insertFromTemplate",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"items":{"minItems":1,"maxItems":50,"type":"array","items":{"type":"object","properties":{"blockId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"}},"required":["blockId","date"]}}},"required":["items"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "createBlock",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"title":{"type":"string","minLength":1,"maxLength":120},"categoryId":{"anyOf":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"null"}]},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"startMin":{"type":"integer","minimum":0,"maximum":1439},"durationMin":{"type":"integer","minimum":15,"maximum":1440},"recurrence":{"anyOf":[{"type":"object","properties":{"freq":{"type":"string","enum":["daily","weekdays","weekly","custom"]},"byWeekday":{"type":"array","items":{"type":"integer","minimum":1,"maximum":7}},"until":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"}},"required":["freq"]},{"type":"null"}]},"note":{"type":"string","maxLength":2000},"remind":{"type":"boolean"},"tasks":{"maxItems":50,"type":"array","items":{"type":"string","minLength":1,"maxLength":200}},"project":{"anyOf":[{"type":"object","properties":{"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"origin":{"type":"string","enum":["project","calendar"]}},"required":["id","origin"]},{"type":"null"}]}},"required":["title","categoryId","date","startMin","durationMin","recurrence","note","remind"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "changeOccurrence",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"blockId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"scope":{"type":"string","enum":["this","following","all"]},"patch":{"type":"object","properties":{"title":{"type":"string","minLength":1,"maxLength":120},"categoryId":{"anyOf":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"null"}]},"note":{"anyOf":[{"type":"string","maxLength":2000},{"type":"null"}]},"remind":{"type":"boolean"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"startMin":{"type":"integer","minimum":0,"maximum":1439},"durationMin":{"type":"integer","minimum":15,"maximum":1440},"recurrence":{"anyOf":[{"type":"object","properties":{"freq":{"type":"string","enum":["daily","weekdays","weekly","custom"]},"byWeekday":{"type":"array","items":{"type":"integer","minimum":1,"maximum":7}},"until":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"}},"required":["freq"]},{"type":"null"}]},"project":{"anyOf":[{"type":"object","properties":{"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"origin":{"type":"string","enum":["series","project","calendar"]}},"required":["id","origin"]},{"type":"null"}]}}},"delete":{"type":"boolean"},"undo":{"type":"boolean"},"discard":{"type":"boolean"}},"required":["blockId","date","scope"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "setFirstStepsHidden",
        "active",
        "{"type":"array","prefixItems":[{"type":"boolean"}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "payBooking",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}],"items":false,"minItems":2,"maxItems":2}",
      ],
      [
        "toggleItem",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"boolean"}],"items":false,"minItems":3,"maxItems":3}",
      ],
      [
        "undoTrip",
        "active",
        "{"type":"array","prefixItems":[{"$ref":"#/$defs/__schema0"}],"items":false,"minItems":1,"maxItems":1,"$defs":{"__schema0":{"anyOf":[{"type":"string"},{"type":"number"},{"type":"boolean"},{"type":"null"},{"type":"array","items":{"$ref":"#/$defs/__schema0"}},{"type":"object","propertyNames":{"type":"string"},"additionalProperties":{"$ref":"#/$defs/__schema0"}}]}}}",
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
