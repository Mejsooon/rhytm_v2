import { expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("@/features/health/actions", () => ({ confirmStart: vi.fn(), setHealthConsent: vi.fn() }));
vi.mock("@/features/settings/account-actions", () => ({ restoreAccount: vi.fn() }));
vi.mock("@/features/habits/actions", () => ({ setHabitCheck: vi.fn(), setHabitProgress: vi.fn() }));
vi.mock("@/features/food/entry-actions", () => ({}));
vi.mock("@/features/sport/actions", () => ({ saveRun: vi.fn() }));
vi.mock("@/features/sport/activity-actions", () => ({}));
vi.mock("@/features/sport/session-actions", () => ({}));
vi.mock("@/features/sport/gym-actions", () => ({}));
vi.mock("@/features/sport/exercise-actions", () => ({}));
vi.mock("@/features/notifications/inbox-actions", () => ({}));
vi.mock("@/features/notifications/push-actions", () => ({}));
vi.mock("@/features/tasks/actions", () => ({ toggleTask: vi.fn() }));
vi.mock("@/features/calendar/actions", () => ({}));
vi.mock("@/features/today/actions", () => ({}));
vi.mock("@/features/today/status-actions", () => ({}));
vi.mock("@/features/travel/actions", () => ({}));
vi.mock("@/features/calendar/settings-actions", () => ({}));
vi.mock("@/features/projects/block-tasks", () => ({}));
vi.mock("./calendar", () => ({}));
vi.mock("./habits", () => ({}));
vi.mock("./notifications", () => ({}));
vi.mock("./modules", () => ({}));
vi.mock("./search", () => ({}));
vi.mock("./settings", () => ({}));
vi.mock("@/features/settings/load-settings", () => ({}));
vi.mock("@/features/settings/actions", () => ({}));
vi.mock("@/features/settings/avatar-bytes", () => ({}));
vi.mock("@/features/categories/actions", () => ({}));
vi.mock("@/features/food/goal-actions", () => ({}));
vi.mock("@/features/notifications/actions", () => ({}));
vi.mock("@/features/pages/doc-actions", () => ({}));
vi.mock("@/features/modules/actions", () => ({}));
vi.mock("./sport", () => ({}));
vi.mock("./money", () => ({}));
vi.mock("@/features/money/actions", () => ({}));
vi.mock("./today", () => ({}));
vi.mock("./trash", () => ({}));
vi.mock("@/features/settings/trash-actions", () => ({}));
vi.mock("@/features/help/actions", () => ({}));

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
        "onboarding",
        "onboarding",
        "{"type":"array","prefixItems":[],"items":false,"maxItems":0}",
      ],
      [
        "saveOnboardingStep",
        "onboarding active",
        "{"type":"array","prefixItems":[{"type":"number","enum":[1,2,3]},{}],"items":false,"minItems":2,"maxItems":2}",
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
        "calendar",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"from":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"to":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"}},"required":["from","to"],"additionalProperties":false}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "saveCalendarLayers",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"showSport":{"type":"boolean"},"showRenewals":{"type":"boolean"},"showPages":{"type":"boolean"}},"additionalProperties":false}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "addTask",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"blockId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"title":{"type":"string","minLength":1,"maxLength":200}},"required":["blockId","date","title"],"additionalProperties":false}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "deleteTask",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}},"required":["id"],"additionalProperties":false}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "loadBlockTaskOptions",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"anyOf":[{"type":"object","properties":{"blockId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"}},"required":["blockId","date"],"additionalProperties":false},{"type":"null"}]}],"items":false,"minItems":2,"maxItems":2}",
      ],
      [
        "setBlockTasks",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"blockId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"taskIds":{"maxItems":200,"type":"array","items":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}},"mode":{"type":"string","enum":["add","set"]}},"required":["blockId","date","taskIds","mode"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "undoBlockTasks",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"inserted":{"maxItems":500,"type":"array","items":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}},"moved":{"maxItems":500,"type":"array","items":{"type":"object","properties":{"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"block_id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"occurrence_date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"due_date":{"anyOf":[{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},{"type":"null"}]}},"required":["id","block_id","occurrence_date","due_date"]}},"deleted":{"maxItems":500,"type":"array","items":{"type":"object","properties":{"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"block_id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"occurrence_date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"due_date":{"anyOf":[{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},{"type":"null"}]},"title":{"type":"string","minLength":1,"maxLength":200},"position":{"type":"integer","minimum":-9007199254740991,"maximum":9007199254740991},"project_task_id":{"anyOf":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"null"}]},"done":{"type":"boolean"},"done_at":{"anyOf":[{"type":"string","format":"date-time","pattern":"^(?:(?:\\\\d\\\\d[2468][048]|\\\\d\\\\d[13579][26]|\\\\d\\\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\\\d|30)|(?:02)-(?:0[1-9]|1\\\\d|2[0-8])))T(?:(?:[01]\\\\d|2[0-3]):[0-5]\\\\d:[0-5]\\\\d(?:\\\\.\\\\d+)?(?:Z|([+-](?:[01]\\\\d|2[0-3]):[0-5]\\\\d)))$"},{"type":"null"}]}},"required":["id","block_id","occurrence_date","due_date","title","position","project_task_id"]}}},"required":["inserted","moved","deleted"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "movePoint",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"object","properties":{"day":{"type":"integer","minimum":1,"maximum":31},"startMin":{"type":"integer","minimum":0,"maximum":1439},"endMin":{"anyOf":[{"type":"integer","minimum":0,"maximum":1440},{"type":"null"}]}},"required":["day","startMin","endMin"]}],"items":false,"minItems":3,"maxItems":3}",
      ],
      [
        "setPointCalendar",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"boolean"}],"items":false,"minItems":3,"maxItems":3}",
      ],
      [
        "setBookingCalendar",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"boolean"}],"items":false,"minItems":3,"maxItems":3}",
      ],
      [
        "restoreSkipped",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"string","pattern":"^[bt]:[0-9a-f-]{36}:\\\\d{4}-\\\\d{2}-\\\\d{2}$"}],"items":false,"minItems":2,"maxItems":2}",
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
        "{"type":"array","prefixItems":[{"type":"object","properties":{"blockId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"to":{"type":"object","properties":{"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"startMin":{"type":"integer","minimum":0,"maximum":1439}},"required":["date","startMin"]},"scope":{"type":"string","enum":["all","rest"]},"newId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}},"required":["blockId","date","to","scope"]}],"items":false,"minItems":1,"maxItems":1}",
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
        "createCategory",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"name":{"type":"string"},"color":{"type":"string"}},"required":["name","color"],"additionalProperties":false}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "moveSession",
        "active",
        "{"type":"array","prefixItems":[{"anyOf":[{"type":"object","properties":{"sessionId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}},"required":["sessionId"]},{"type":"object","properties":{"templateId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"}},"required":["templateId","date"]}]},{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},{"type":"string","pattern":"^([01]\\\\d|2[0-3]):[0-5]\\\\d$"},{"type":"string","pattern":"^([01]\\\\d|2[0-3]):[0-5]\\\\d$"},{"type":"object","properties":{"endDate":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"}}}],"items":false,"minItems":2,"maxItems":5}",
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
        "createHabit",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"goal":{"anyOf":[{"type":"object","properties":{"qty":{"type":"number","exclusiveMinimum":0,"maximum":100000},"unit":{"type":"string","minLength":1,"maxLength":12}},"required":["qty","unit"]},{"type":"null"}]},"countsReading":{"type":"boolean"},"name":{"type":"string","minLength":1,"maxLength":80},"schedule":{"type":"object","properties":{"type":{"type":"string","enum":["daily","weekdays","times_per_week"]},"weekdays":{"type":"array","items":{"type":"integer","minimum":1,"maximum":7}},"timesPerWeek":{"anyOf":[{"type":"integer","minimum":-9007199254740991,"maximum":9007199254740991},{"type":"null"}]}},"required":["type","weekdays","timesPerWeek"]},"remindAt":{"anyOf":[{"type":"string","pattern":"^([01]\\\\d|2[0-3]):[0-5]\\\\d$"},{"type":"null"}]},"showOnToday":{"type":"boolean"},"icon":{"type":"string","enum":["act","water","book","pill","phone","cookie","moon","leaf","pen","sun"]},"color":{"type":"string","enum":["szalwia","oliwka","piasek","grafit","lupek"]},"blockId":{"anyOf":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"null"}]}},"required":["name","schedule","remindAt","showOnToday"]},{"type":"object","properties":{"fitToday":{"type":"boolean"}},"additionalProperties":false}],"items":false,"minItems":2,"maxItems":2}",
      ],
      [
        "discardHabit",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "habits",
        "active",
        "{"type":"array","prefixItems":[],"items":false,"maxItems":0}",
      ],
      [
        "updateHabit",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"object","properties":{"goal":{"anyOf":[{"type":"object","properties":{"qty":{"type":"number","exclusiveMinimum":0,"maximum":100000},"unit":{"type":"string","minLength":1,"maxLength":12}},"required":["qty","unit"]},{"type":"null"}]},"countsReading":{"type":"boolean"},"name":{"type":"string","minLength":1,"maxLength":80},"schedule":{"type":"object","properties":{"type":{"type":"string","enum":["daily","weekdays","times_per_week"]},"weekdays":{"type":"array","items":{"type":"integer","minimum":1,"maximum":7}},"timesPerWeek":{"anyOf":[{"type":"integer","minimum":-9007199254740991,"maximum":9007199254740991},{"type":"null"}]}},"required":["type","weekdays","timesPerWeek"]},"remindAt":{"anyOf":[{"type":"string","pattern":"^([01]\\\\d|2[0-3]):[0-5]\\\\d$"},{"type":"null"}]},"showOnToday":{"type":"boolean"},"icon":{"type":"string","enum":["act","water","book","pill","phone","cookie","moon","leaf","pen","sun"]},"color":{"type":"string","enum":["szalwia","oliwka","piasek","grafit","lupek"]},"blockId":{"anyOf":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"null"}]}},"required":["name","schedule","remindAt","showOnToday"]}],"items":false,"minItems":2,"maxItems":2}",
      ],
      [
        "undoHabitEdit",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"object","properties":{"input":{"type":"object","properties":{"goal":{"anyOf":[{"type":"object","properties":{"qty":{"type":"number","exclusiveMinimum":0,"maximum":100000},"unit":{"type":"string","minLength":1,"maxLength":12}},"required":["qty","unit"]},{"type":"null"}]},"countsReading":{"type":"boolean"},"name":{"type":"string","minLength":1,"maxLength":80},"schedule":{"type":"object","properties":{"type":{"type":"string","enum":["daily","weekdays","times_per_week"]},"weekdays":{"type":"array","items":{"type":"integer","minimum":1,"maximum":7}},"timesPerWeek":{"anyOf":[{"type":"integer","minimum":-9007199254740991,"maximum":9007199254740991},{"type":"null"}]}},"required":["type","weekdays","timesPerWeek"]},"remindAt":{"anyOf":[{"type":"string","pattern":"^([01]\\\\d|2[0-3]):[0-5]\\\\d$"},{"type":"null"}]},"showOnToday":{"type":"boolean"},"icon":{"type":"string","enum":["act","water","book","pill","phone","cookie","moon","leaf","pen","sun"]},"color":{"type":"string","enum":["szalwia","oliwka","piasek","grafit","lupek"]},"blockId":{"anyOf":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"null"}]}},"required":["name","schedule","remindAt","showOnToday"]},"links":{"maxItems":200,"type":"array","items":{"type":"object","properties":{"blockId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"from":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"to":{"anyOf":[{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},{"type":"null"}]}},"required":["blockId","from","to"]}}},"required":["input"]}],"items":false,"minItems":2,"maxItems":2}",
      ],
      [
        "deleteHabit",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "setHabitArchived",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"boolean"},{"type":"object","properties":{"fitToday":{"type":"boolean"}},"additionalProperties":false}],"items":false,"minItems":3,"maxItems":3}",
      ],
      [
        "undoHabitArchive",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"object","properties":{"day":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"schedules":{"maxItems":50,"type":"array","items":{"type":"object","properties":{"validFrom":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"type":{"type":"string","enum":["daily","weekdays","times_per_week","paused"]},"weekdays":{"maxItems":7,"type":"array","items":{"type":"integer","minimum":1,"maximum":7}},"timesPerWeek":{"anyOf":[{"type":"integer","minimum":1,"maximum":7},{"type":"null"}]}},"required":["validFrom","type","weekdays","timesPerWeek"]}},"showOnToday":{"type":"boolean"}},"required":["day","schedules","showOnToday"]}],"items":false,"minItems":2,"maxItems":2}",
      ],
      [
        "addHabitNote",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},{"type":"string","minLength":1,"maxLength":500}],"items":false,"minItems":3,"maxItems":3}",
      ],
      [
        "deleteHabitNote",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "saveSleepLog",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"sleptAt":{"type":"string","pattern":"^([01]\\\\d|2[0-3]):[0-5]\\\\d$"},"wokeAt":{"type":"string","pattern":"^([01]\\\\d|2[0-3]):[0-5]\\\\d$"},"feeling":{"anyOf":[{"anyOf":[{"type":"number","const":1},{"type":"number","const":2},{"type":"number","const":3},{"type":"number","const":4},{"type":"number","const":5}]},{"type":"null"}]},"tags":{"type":"array","items":{"type":"string","enum":["Kawa po 16","Ekran w łóżku","Trening","Alkohol","Stres","Późny posiłek"]}},"note":{"anyOf":[{"type":"string","maxLength":1000},{"type":"null"}]},"wakeups":{"anyOf":[{"type":"integer","minimum":0,"maximum":9},{"type":"null"}]}},"required":["date","sleptAt","wokeAt","feeling","tags","note"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "deleteSleepLog",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "setHabitReminder",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"anyOf":[{"type":"string","pattern":"^([01]\\\\d|2[0-3]):[0-5]\\\\d$"},{"type":"null"}]}],"items":false,"minItems":2,"maxItems":2}",
      ],
      [
        "setHealthConsent",
        "active",
        "{"type":"array","prefixItems":[{"type":"boolean"}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "saveRun",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"kind":{"type":"string","enum":["easy","tempo","intervals","long","race"]},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"start":{"type":"string","pattern":"^([01]\\\\d|2[0-3]):[0-5]\\\\d$"},"distanceKm":{"type":["number","null"]},"durationS":{"anyOf":[{"type":"integer","minimum":-9007199254740991,"maximum":9007199254740991},{"type":"null"}]},"difficulty":{"anyOf":[{"type":"integer","minimum":1,"maximum":10},{"type":"null"}]},"note":{"type":"string","maxLength":1000},"showInCalendar":{"type":"boolean"},"plannedMin":{"anyOf":[{"type":"integer","minimum":1,"maximum":1440},{"type":"null"}]},"feeling":{"anyOf":[{"type":"string","enum":["great","good","hard","pain"]},{"type":"null"}]}},"required":["kind","date","start","distanceKm","durationS","difficulty","note","showInCalendar","plannedMin","feeling"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "planGymSession",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"sessionId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"templateId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"originalDate":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"start":{"type":"string","pattern":"^([01]\\\\d|2[0-3]):[0-5]\\\\d$"},"end":{"type":"string","pattern":"^([01]\\\\d|2[0-3]):[0-5]\\\\d$"},"endDate":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"showInCalendar":{"type":"boolean"},"newTemplateId":{"anyOf":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"null"}]}},"required":["date","start","end","showInCalendar"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "copyWorkout",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"}],"items":false,"minItems":2,"maxItems":2}",
      ],
      [
        "sport",
        "active",
        "{"type":"array","prefixItems":[],"items":false,"maxItems":0}",
      ],
      [
        "saveWorkout",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"isEdit":{"type":"boolean"},"plan":{"anyOf":[{"anyOf":[{"type":"object","properties":{"sessionId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}},"required":["sessionId"]},{"type":"object","properties":{"templateId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"}},"required":["templateId","date"]}]},{"type":"null"}]},"templateId":{"anyOf":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"null"}]},"title":{"type":"string","minLength":1,"maxLength":80},"log":{"type":"object","properties":{"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"start":{"type":"string","pattern":"^([01]\\\\d|2[0-3]):[0-5]\\\\d$"},"durationMin":{"type":"integer","minimum":1,"maximum":1440},"difficulty":{"anyOf":[{"type":"integer","minimum":1,"maximum":10},{"type":"null"}]},"note":{"anyOf":[{"type":"string","maxLength":1000},{"type":"null"}]},"updateTemplate":{"type":"boolean"}},"required":["date","start","durationMin","difficulty","note","updateTemplate"]},"newTemplate":{"anyOf":[{"type":"string","minLength":1,"maxLength":60},{"type":"null"}]},"exercises":{"minItems":1,"maxItems":50,"type":"array","items":{"type":"object","properties":{"id":{"anyOf":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"null"}]},"name":{"type":"string","minLength":1,"maxLength":60},"restS":{"type":"integer","minimum":0,"maximum":1800},"note":{"type":"string","maxLength":500},"sets":{"minItems":1,"maxItems":100,"type":"array","items":{"type":"object","properties":{"type":{"type":"string","enum":["N","W","D","F"]},"kg":{"anyOf":[{"type":"number","minimum":0,"maximum":1000},{"type":"null"}]},"reps":{"anyOf":[{"type":"integer","minimum":0,"maximum":999},{"type":"null"}]},"seconds":{"anyOf":[{"type":"integer","minimum":1,"maximum":86400},{"type":"null"}]},"km":{"anyOf":[{"type":"number","exclusiveMinimum":0,"maximum":300},{"type":"null"}]}},"required":["type","kg","reps","seconds","km"],"additionalProperties":false}}},"required":["id","name","restS","sets"],"additionalProperties":false}}},"required":["id","isEdit","plan","templateId","title","log","newTemplate","exercises"],"additionalProperties":false}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "saveExercise",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"name":{"type":"string","minLength":1,"maxLength":60},"kind":{"type":"string","enum":["wr","bw","wbw","dur","dist"]},"group":{"type":"string","enum":["Klatka","Plecy","Barki","Biceps","Triceps","Nogi","Brzuch","Inne"]},"equipment":{"type":"string","enum":["","Sztanga","Hantle","Kettlebell","Wyciąg","Maszyna","Masa ciała","Guma"]},"restS":{"anyOf":[{"type":"integer","minimum":0,"maximum":1800},{"type":"null"}]},"note":{"type":"string","maxLength":500},"targets":{"maxItems":1000,"type":"array","items":{"type":"object","properties":{"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"repsText":{"type":"string","maxLength":20}},"required":["id","repsText"]}}},"required":["name","kind","group","equipment"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "setExerciseHidden",
        "active",
        "{"type":"array","prefixItems":[{"anyOf":[{"type":"object","properties":{"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}},"required":["id"]},{"type":"object","properties":{"name":{"type":"string","minLength":1,"maxLength":60}},"required":["name"]}]},{"type":"boolean"}],"items":false,"minItems":2,"maxItems":2}",
      ],
      [
        "deleteExercise",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "saveTemplate",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"name":{"type":"string","minLength":1,"maxLength":60},"weekdays":{"type":"array","items":{"type":"integer","minimum":1,"maximum":7}},"startTime":{"type":"string","pattern":"^([01]\\\\d|2[0-3]):[0-5]\\\\d$"},"items":{"minItems":1,"maxItems":50,"type":"array","items":{"type":"object","properties":{"exerciseName":{"type":"string","minLength":1,"maxLength":60},"setsCount":{"type":"integer","minimum":1,"maximum":10},"repsText":{"type":"string","maxLength":20},"restS":{"type":"integer","minimum":0,"maximum":1800}},"required":["exerciseName","setsCount","repsText","restS"]}}},"required":["name","weekdays","startTime","items"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "deleteTemplate",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "saveSessionAsTemplate",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"string","minLength":1,"maxLength":60}],"items":false,"minItems":2,"maxItems":2}",
      ],
      [
        "money",
        "active",
        "{"type":"array","prefixItems":[{"anyOf":[{"type":"string","pattern":"^[1-9]\\\\d{3}-(0[1-9]|1[0-2])$"},{"type":"null"}]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "moneyMonth",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","pattern":"^[1-9]\\\\d{3}-(0[1-9]|1[0-2])$"}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "searchMoney",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","minLength":2,"maxLength":100}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "addTransaction",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"kind":{"type":"string","enum":["expense","income","transfer"]},"amount":{"type":"integer","minimum":-999999999,"maximum":999999999},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"description":{"type":"string","maxLength":200},"categoryId":{"anyOf":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"null"}]},"incomeOther":{"type":"boolean"},"accountId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"toAccountId":{"anyOf":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"null"}]},"tripId":{"anyOf":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"null"}]}},"required":["kind","amount","date","description","categoryId","incomeOther","accountId","toAccountId","tripId"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "updateTransaction",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"object","properties":{"kind":{"type":"string","enum":["expense","income","transfer"]},"amount":{"type":"integer","minimum":-999999999,"maximum":999999999},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"description":{"type":"string","maxLength":200},"categoryId":{"anyOf":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"null"}]},"incomeOther":{"type":"boolean"},"accountId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"toAccountId":{"anyOf":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"null"}]},"tripId":{"anyOf":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"null"}]}},"required":["kind","amount","date","description","categoryId","incomeOther","accountId","toAccountId","tripId"]}],"items":false,"minItems":2,"maxItems":2}",
      ],
      [
        "duplicateTransaction",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "deleteTransactions",
        "active",
        "{"type":"array","prefixItems":[{"minItems":1,"maxItems":500,"type":"array","items":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "restoreTransactions",
        "active",
        "{"type":"array","prefixItems":[{"minItems":1,"maxItems":500,"type":"array","items":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "discardTransaction",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "markMissed",
        "active",
        "{"type":"array","prefixItems":[{"anyOf":[{"type":"object","properties":{"sessionId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}},"required":["sessionId"]},{"type":"object","properties":{"templateId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"}},"required":["templateId","date"]}]},{"anyOf":[{"type":"string","enum":["no_time","tired","injury","weather","unexpected"]},{"type":"null"}]}],"items":false,"minItems":2,"maxItems":2}",
      ],
      [
        "restoreToPlan",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "extendRun",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"number","exclusiveMinimum":0,"maximum":300}],"items":false,"minItems":2,"maxItems":2}",
      ],
      [
        "dayBusy",
        "active",
        "{"type":"array","prefixItems":[{"anyOf":[{"type":"string","maxLength":100},{"type":"null"}]},{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"}],"items":false,"minItems":2,"maxItems":2}",
      ],
      [
        "saveActivity",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"kind":{"type":"string","minLength":1,"maxLength":40},"color":{"type":"string","pattern":"^#[0-9a-f]{6}$"},"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"hasDistance":{"type":"boolean"},"done":{"type":"boolean"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"start":{"type":"string","pattern":"^([01]\\\\d|2[0-3]):[0-5]\\\\d$"},"durationS":{"anyOf":[{"type":"integer","minimum":60,"maximum":86400},{"type":"null"}]},"distanceKm":{"anyOf":[{"type":"number","exclusiveMinimum":0,"maximum":1000},{"type":"null"}]},"difficulty":{"anyOf":[{"type":"integer","minimum":1,"maximum":10},{"type":"null"}]},"note":{"type":"string","maxLength":1000},"showInCalendar":{"type":"boolean"}},"required":["kind","color","hasDistance","done","date","start","durationS","distanceKm","difficulty","note","showInCalendar"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "undoSession",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"anyOf":[{"type":"object","properties":{"startLocal":{"type":"string","pattern":"^(?:(?:\\\\d\\\\d[2468][048]|\\\\d\\\\d[13579][26]|\\\\d\\\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\\\d|30)|(?:02)-(?:0[1-9]|1\\\\d|2[0-8])))T(?:(?:[01]\\\\d|2[0-3]):[0-5]\\\\d:[0-5]\\\\d(?:\\\\.\\\\d+)?(?:Z)|(?:[01]\\\\d|2[0-3]):[0-5]\\\\d(?::[0-5]\\\\d(?:\\\\.\\\\d+)?)?)$"},"endLocal":{"anyOf":[{"type":"string","pattern":"^(?:(?:\\\\d\\\\d[2468][048]|\\\\d\\\\d[13579][26]|\\\\d\\\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\\\d|30)|(?:02)-(?:0[1-9]|1\\\\d|2[0-8])))T(?:(?:[01]\\\\d|2[0-3]):[0-5]\\\\d:[0-5]\\\\d(?:\\\\.\\\\d+)?(?:Z)|(?:[01]\\\\d|2[0-3]):[0-5]\\\\d(?::[0-5]\\\\d(?:\\\\.\\\\d+)?)?)$"},{"type":"null"}]},"showInCalendar":{"type":"boolean"},"skippedAt":{"anyOf":[{"type":"string","format":"date-time","pattern":"^(?:(?:\\\\d\\\\d[2468][048]|\\\\d\\\\d[13579][26]|\\\\d\\\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\\\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\\\\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\\\\d|30)|(?:02)-(?:0[1-9]|1\\\\d|2[0-8])))T(?:(?:[01]\\\\d|2[0-3]):[0-5]\\\\d:[0-5]\\\\d(?:\\\\.\\\\d+)?(?:Z|([+-](?:[01]\\\\d|2[0-3]):[0-5]\\\\d)))$"},{"type":"null"}]},"skipReason":{"anyOf":[{"type":"string","enum":["no_time","tired","injury","weather","unexpected"]},{"type":"null"}]},"distanceKm":{"anyOf":[{"type":"number","exclusiveMinimum":0,"maximum":300},{"type":"null"}]},"draft":{"type":"boolean"}},"required":["startLocal","endLocal","showInCalendar","skippedAt","skipReason"]},{"type":"null"}]}],"items":false,"minItems":2,"maxItems":2}",
      ],
      [
        "deleteItems",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"sessionIds":{"type":"array","items":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}},"occurrences":{"type":"array","items":{"type":"object","properties":{"templateId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"}},"required":["templateId","date"]}}},"required":["sessionIds","occurrences"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "addTripExpense",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"object","properties":{"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"description":{"type":"string","minLength":1,"maxLength":200},"amount":{"type":"integer","minimum":1,"maximum":999999999},"accountId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"}},"required":["id","description","amount"]}],"items":false,"minItems":2,"maxItems":2}",
      ],
      [
        "deleteTripExpense",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}],"items":false,"minItems":2,"maxItems":2}",
      ],
      [
        "saveDaySummary",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"items":{"minItems":1,"maxItems":200,"type":"array","items":{"type":"object","properties":{"blockId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"status":{"type":"string","enum":["done","missed","move"]},"reason":{"anyOf":[{"type":"string","enum":["no_time","tired","unexpected","forgot"]},{"type":"null"}]},"to":{"type":"object","properties":{"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"startMin":{"type":"integer","minimum":0,"maximum":1439}},"required":["date","startMin"]},"scope":{"type":"string","enum":["all","rest"]},"newId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}},"required":["blockId","date","status"]}}},"required":["items"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "changeEntries",
        "active",
        "{"type":"array","prefixItems":[{"minItems":1,"maxItems":200,"type":"array","items":{"oneOf":[{"type":"object","properties":{"op":{"type":"string","const":"add"},"newId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"meal":{"type":"string","enum":["br","lu","sn","di"]},"recipeId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"productId":{"anyOf":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"string","pattern":"^lib:[a-z0-9-]{1,80}$"}]},"qty":{"type":"number","minimum":0,"maximum":2000},"measureQty":{"anyOf":[{"type":"number","minimum":0,"maximum":2000},{"type":"null"}]},"eaten":{"type":"boolean"}},"required":["op","date","meal","qty"]},{"type":"object","properties":{"op":{"type":"string","const":"status"},"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"status":{"type":"string","enum":["plan","eaten","skipped"]}},"required":["op","id","status"]},{"type":"object","properties":{"op":{"type":"string","const":"qty"},"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"qty":{"type":"number","minimum":0,"maximum":2000},"measureQty":{"anyOf":[{"type":"number","minimum":0,"maximum":2000},{"type":"null"}]}},"required":["op","id","qty"]},{"type":"object","properties":{"op":{"type":"string","const":"move"},"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"meal":{"type":"string","enum":["br","lu","sn","di"]}},"required":["op","id","date","meal"]},{"type":"object","properties":{"op":{"type":"string","const":"duplicate"},"newId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"meal":{"type":"string","enum":["br","lu","sn","di"]}},"required":["op","id","date","meal"]},{"type":"object","properties":{"op":{"type":"string","const":"remove"},"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}},"required":["op","id"]}]}}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "undoMovedRest",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"blockId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"date":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"newId":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"dueDate":{"type":"string","pattern":"^\\\\d{4}-\\\\d{2}-\\\\d{2}$"},"status":{"anyOf":[{"type":"object","properties":{"status":{"anyOf":[{"type":"string","enum":["done","partial","missed"]},{"type":"null"}]},"reason":{"anyOf":[{"type":"string","enum":["no_time","tired","unexpected","forgot"]},{"type":"null"}]},"decidedAt":{"anyOf":[{"type":"string","maxLength":40},{"type":"null"}]},"moves":{"type":"integer","minimum":0,"maximum":999},"movedAt":{"anyOf":[{"type":"string","maxLength":40},{"type":"null"}]}},"required":["status","decidedAt","moves","movedAt"]},{"type":"null"}]}},"required":["blockId","date","newId","dueDate","status"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "notifications",
        "active",
        "{"type":"array","prefixItems":[],"items":false,"maxItems":0}",
      ],
      [
        "markNotificationsRead",
        "active",
        "{"type":"array","prefixItems":[{"minItems":1,"maxItems":100,"type":"array","items":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "savePhoneDevice",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"token":{"type":"string","maxLength":300},"label":{"type":"string","maxLength":80}},"required":["token","label"],"additionalProperties":false}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "modules",
        "active",
        "{"type":"array","prefixItems":[],"items":false,"maxItems":0}",
      ],
      [
        "setModule",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","enum":["pieniadze","nauka","projekty","podroze","odzywianie"]},{"type":"boolean"}],"items":false,"minItems":2,"maxItems":2}",
      ],
      [
        "setModuleOrder",
        "active",
        "{"type":"array","prefixItems":[{"maxItems":6,"type":"array","items":{"type":"string","enum":["sport","pieniadze","nauka","projekty","podroze","odzywianie"]}}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "createPage",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"title":{"type":"string","maxLength":200},"icon":{"type":"string","maxLength":40},"kind":{"type":"string","enum":["blank","tasks","database"]}},"required":["title","icon","kind"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "search",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","maxLength":100}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "settings",
        "active",
        "{"type":"array","prefixItems":[],"items":false,"maxItems":0}",
      ],
      [
        "accountSettings",
        "active",
        "{"type":"array","prefixItems":[],"items":false,"maxItems":0}",
      ],
      [
        "saveProfile",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"display_name":{"type":"string","maxLength":100},"timezone":{"type":"string","maxLength":100},"weight_kg":{"type":"string","maxLength":100},"height_cm":{"type":"string","maxLength":100}},"additionalProperties":false}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "saveGoals",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","propertyNames":{"type":"string","maxLength":100},"additionalProperties":{"anyOf":[{"type":"boolean"},{"type":"number"},{"type":"string","maxLength":100}]}}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "saveClock",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","enum":["12","24"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "saveTrackedSports",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","propertyNames":{"type":"string","maxLength":100},"additionalProperties":{"type":"object","properties":{"on":{"type":"boolean"},"goal":{"type":["number","null"]}},"required":["on","goal"],"additionalProperties":false}}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "saveFoodGoal",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"baseKcal":{"type":"integer","minimum":1200,"maximum":5000},"goal":{"type":"string","enum":["cut","keep","bulk"]},"own":{"type":"boolean"},"proteinG":{"type":"integer","minimum":0,"maximum":600},"fatG":{"type":"integer","minimum":0,"maximum":400}},"required":["baseKcal","goal","own","proteinG","fatG"]}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "saveCalendarSettings",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"view":{"type":"string","enum":["dzien","tydzien","miesiac"]},"blockMin":{"anyOf":[{"type":"number","const":30},{"type":"number","const":45},{"type":"number","const":60},{"type":"number","const":90}]},"weekNumbers":{"type":"boolean"},"showSport":{"type":"boolean"},"showRenewals":{"type":"boolean"},"showPages":{"type":"boolean"},"confirmAsk":{"type":"boolean"},"eveningSummary":{"type":"boolean"},"eveningSummaryMin":{"type":"integer","minimum":1140,"maximum":1380,"multipleOf":30},"autoRoutines":{"type":"boolean"}}}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "updateCategory",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"name":{"type":"string","maxLength":100},"color":{"type":"string","maxLength":100}},"required":["id"],"additionalProperties":false}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "setCategoryHidden",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"hidden":{"type":"boolean"}},"required":["id","hidden"],"additionalProperties":false}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "moveCategory",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},"dir":{"type":"number","enum":[-1,1]}},"required":["id","dir"],"additionalProperties":false}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "deleteCategory",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"id":{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}},"required":["id"],"additionalProperties":false}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "saveNotificationSettings",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","propertyNames":{"type":"string","maxLength":100},"additionalProperties":{"anyOf":[{"type":"boolean"},{"type":"string","maxLength":100},{"type":"number","const":5},{"type":"null"}]}}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "setDeviceEnabled",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"boolean"}],"items":false,"minItems":2,"maxItems":2}",
      ],
      [
        "sendTestPush",
        "active",
        "{"type":"array","prefixItems":[],"items":false,"maxItems":0}",
      ],
      [
        "savePhoto",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","maxLength":2900000}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "removePhoto",
        "active",
        "{"type":"array","prefixItems":[],"items":false,"maxItems":0}",
      ],
      [
        "changeEmail",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","maxLength":254}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "changePassword",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"current":{"type":"string","maxLength":1000},"next":{"type":"string","maxLength":1000},"repeat":{"type":"string","maxLength":1000}},"required":["current","next","repeat"],"additionalProperties":false}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "signOutOthers",
        "active",
        "{"type":"array","prefixItems":[],"items":false,"maxItems":0}",
      ],
      [
        "revokeSession",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "deleteAccount",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","maxLength":100}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "trash",
        "active",
        "{"type":"array","prefixItems":[],"items":false,"maxItems":0}",
      ],
      [
        "restoreFromTrash",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","enum":["page","database","row","password","subscription","book","course","project","task","trip","point","booking","recipe","product","habit","block","transaction"]},{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"string"}],"items":false,"minItems":3,"maxItems":3}",
      ],
      [
        "undoRestore",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","enum":["page","database","row","password","subscription","book","course","project","task","trip","point","booking","recipe","product","habit","block","transaction"]},{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"anyOf":[{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"},{"type":"null"}]}],"items":false,"minItems":3,"maxItems":3}",
      ],
      [
        "removeForever",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","enum":["page","database","row","password","subscription","book","course","project","task","trip","point","booking","recipe","product","habit","block","transaction"]},{"type":"string","format":"uuid","pattern":"^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$"}],"items":false,"minItems":2,"maxItems":2}",
      ],
      [
        "emptyTrash",
        "active",
        "{"type":"array","prefixItems":[{"type":"string","maxLength":40}],"items":false,"minItems":1,"maxItems":1}",
      ],
      [
        "sendFeedback",
        "active",
        "{"type":"array","prefixItems":[{"type":"object","properties":{"kind":{"type":"string","enum":["idea","bug","other"]},"message":{"type":"string","minLength":1,"maxLength":4000},"contact":{"type":"boolean"},"context":{"type":"object","properties":{"screen":{"type":"string","maxLength":200},"browser":{"type":"string","maxLength":100},"version":{"type":"string","maxLength":20},"code":{"type":"string","maxLength":100}},"additionalProperties":false}},"required":["kind","message","contact","context"]}],"items":false,"minItems":1,"maxItems":1}",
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
