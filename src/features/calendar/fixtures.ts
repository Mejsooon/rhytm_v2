// Shared test data, not part of the app bundle
import type { SportItem } from "@/features/sport/model";
import type { CategoryRow, RenewalItem } from "./load-calendar";
import type { Occurrence } from "./occurrences";

export function category(
  id: string,
  name: string,
  color: string,
): CategoryRow {
  return {
    id,
    name,
    color,
    hidden: false,
    is_system: false,
    position: 1,
    user_id: "u1",
    created_at: null,
  };
}

export function occurrence(
  key: string,
  date: string,
  startMin: number,
  durationMin: number,
  title: string,
  categoryId: string | null,
): Occurrence {
  return {
    key,
    blockId: key.split(":")[0],
    date,
    startMin,
    durationMin,
    title,
    categoryId,
    note: null,
    remind: false,
    recurring: false,
    recurrence: null,
    modified: false,
  };
}

export function workout(overrides: Partial<SportItem> = {}): SportItem {
  return {
    key: "s:s1",
    kind: "run",
    sessionId: "s1",
    templateId: null,
    date: "2026-11-17",
    startMin: 420,
    durationMin: 58,
    title: "Spokojny",
    planned: false,
    showInCalendar: true,
    distanceKm: 10,
    durationS: 3480,
    kcal: null,
    difficulty: null,
    runKind: "easy",
    note: null,
    startLocal: null,
    endLocal: null,
    skipReason: null,
    feeling: null,
    ...overrides,
  };
}

export function templatePlan(overrides: Partial<SportItem> = {}): SportItem {
  return workout({
    key: "t:t1:2026-11-19",
    kind: "gym",
    sessionId: null,
    templateId: "t1",
    date: "2026-11-19",
    startMin: 18 * 60 + 30,
    durationMin: 90,
    title: "Push",
    planned: true,
    distanceKm: null,
    durationS: null,
    runKind: null,
    ...overrides,
  });
}

export function renewal(overrides: Partial<RenewalItem> = {}): RenewalItem {
  return {
    key: "f-ren:r1:2026-11-21",
    fieldId: "f-ren",
    pageId: "p1",
    pageTitle: "Subscriptions",
    rowId: "r1",
    date: "2026-11-21",
    next: "2026-12-21",
    title: "Netflix",
    amount: 43,
    cycle: "month",
    categoryName: "Kategoria",
    categoryLabel: "Rozrywka",
    ...overrides,
  };
}
