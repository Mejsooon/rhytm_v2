import { expect, test } from "vitest";

import { loadDraft } from "./load-draft";

const blok = (title: string, start: string, duration_min: number, kategoria: string | null = "Praca") => ({
  id: title,
  title,
  start_local: `2026-12-16T${start}:00`,
  duration_min,
  categories: kategoria ? { name: kategoria } : null,
});

test("szkic wraca z zapisanych celów, sportów i bloków; starych wartości nie przenosi", () => {
  const d = loadDraft(
    { display_name: "Ala", goals: ["learn", "student"], tracked_sports: { run: { on: false, goal: null }, gym: { on: true, goal: null }, "pole dance": { on: true, goal: 2 } } },
    [blok("A", "09:00", 240), blok("Nocny", "23:30", 30), blok("Krzywy", "10:05", 30), blok("B", "18:00", 60, null)],
  );
  expect(d).toMatchObject({ name: "Ala", goals: ["learn"], sports: ["Siłownia", "Pole dance"] });
  expect(d.blocks.map((b) => [b.title, b.category, b.start, b.end])).toEqual([
    ["A", "Praca", 540, 780],
    ["B", "Dom", 1080, 1140],
  ]);
});

test("nowe konto: pusty szkic, bez domyślnych sportów", () => {
  expect(loadDraft({ display_name: null, goals: null, tracked_sports: {} }, [])).toMatchObject({ name: "", goals: [], sports: [], blocks: [], when: null });
});
