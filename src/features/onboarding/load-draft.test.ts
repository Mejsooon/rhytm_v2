import { expect, test } from "vitest";

import { loadDraft } from "./load-draft";

const block = (title: string, start: string, duration_min: number, category: string | null = "Praca") => ({
  id: title,
  title,
  start_local: `2026-12-16T${start}:00`,
  duration_min,
  categories: category ? { name: category } : null,
});

test("the draft returns from saved goals, sports and blocks; old values are left out", () => {
  const d = loadDraft(
    { display_name: "Ala", goals: ["learn", "student"], tracked_sports: { run: { on: false, goal: null }, gym: { on: true, goal: null }, "pole dance": { on: true, goal: 2 } } },
    [block("A", "09:00", 240), block("Nocny", "23:30", 30), block("Krzywy", "10:05", 30), block("B", "18:00", 60, null)],
  );
  expect(d).toMatchObject({ name: "Ala", goals: ["learn"], sports: ["Siłownia", "Pole dance"] });
  expect(d.blocks.map((b) => [b.title, b.category, b.start, b.end])).toEqual([
    ["A", "Praca", 540, 780],
    ["B", "Dom", 1080, 1140],
  ]);
});

test("a new account: an empty draft without default sports", () => {
  expect(loadDraft({ display_name: null, goals: null, tracked_sports: {} }, [])).toMatchObject({ name: "", goals: [], sports: [], blocks: [], when: null });
});
