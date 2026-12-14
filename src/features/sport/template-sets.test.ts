import { expect, it } from "vitest";
import { fakeTable } from "@/test-utils/fake-supabase";
import { serieZSzablonu } from "./template-sets";

it("start z szablonu wpisuje przerwę tylko ćwiczeniu, które swojej nie ma", async () => {
  const cwiczenia = fakeTable();
  const tables = { workout_template_items: fakeTable({ data: [{ exercise_id: "e1", position: 1, sets_count: 2, rest_s: 120 }] }), gym_sets: fakeTable(), exercises: cwiczenia };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- atrapa klienta
  expect(await serieZSzablonu({ from: (t: keyof typeof tables) => tables[t] } as any, "u1", "s1", "t1")).toBe(true);
  expect(cwiczenia.update).toHaveBeenCalledWith({ rest_s: 120 });
  expect(cwiczenia.is).toHaveBeenCalledWith("rest_s", null);
});
