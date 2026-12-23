import type { SupabaseClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";

import type { Database } from "@/types/database";
import { CONSENT_VERSION, loadAccess } from "./access";

const client = (health_consent: boolean | null) => {
  const rows: Record<string, object> = {
    profiles: { assistant_enabled: true, plan: "pro", modules: ["odzywianie", "projekty"], address_form: "neutral", health_consent },
    assistant_settings: {
      consented_at: "2026-12-20T10:00:00Z",
      consent_version: CONSENT_VERSION,
      read_modules: ["calendar", "projects", "sport", "habits", "food"],
      change_modules: ["calendar", "sport", "habits", "food"],
      memory_on: true,
    },
  };
  return {
    from: (table: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: rows[table], error: null }) }) }) }),
  } as unknown as SupabaseClient<Database>;
};

it("without the consent to health data the assistant loses sport, sleep, food and memory", async () => {
  const closed = await loadAccess(client(false), "u1");
  expect(closed.sources).toEqual(["calendar", "projects", "habits"]);
  expect(closed.changeModules).toEqual(["calendar", "habits"]);
  expect(closed.memoryOn).toBe(false);
  const open = await loadAccess(client(true), "u1");
  expect(open.sources).toEqual(["calendar", "projects", "sport", "sleep", "habits", "food"]);
  expect(open.changeModules).toEqual(["calendar", "sport", "habits", "food"]);
  expect(open.memoryOn).toBe(true);
});
