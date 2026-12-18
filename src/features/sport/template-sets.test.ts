import { expect, it } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";
import { setsFromTemplate } from "./template-sets";

it("starting from a template sets the rest only for an exercise without its own", async () => {
  const exercises = fakeTable();
  const tables = { workout_template_items: fakeTable({ data: [{ exercise_id: "e1", position: 1, sets_count: 2, rest_s: 120 }] }), gym_sets: fakeTable(), exercises };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- atrapa klienta
  expect(await setsFromTemplate({ from: (t: keyof typeof tables) => tables[t] } as any, "u1", "s1", "t1")).toBe(true);
  expect(exercises.update).toHaveBeenCalledWith({ rest_s: 120 });
  expect(exercises.is).toHaveBeenCalledWith("rest_s", null);
});
