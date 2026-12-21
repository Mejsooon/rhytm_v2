import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(() => { throw new Error("redirect"); }) }));
vi.mock("next/server", () => ({ after: vi.fn() }));

import { withChanges } from "../history";
import { describeLastPlan, describePlan } from "../simple/plans/describe-plan";
import { applyPlan, undoChange } from "./change-actions";
import { loadConversationChanges, loadLastPlan, loadRow, type Db } from "./change-store";
import { storePlan } from "./execute";
import type { MenuPicks } from "./menu";
import { fitsInRow, type PlanForm, type TrainingForm, type WeekForm } from "./plan";
import type { SourceKey } from "../sources";
import type { Slot } from "./targets";
import { FRI, NOW, planDb, uid, USER } from "./test-plan";

let db: ReturnType<typeof planDb>;
const supabase = () => db.client as unknown as Db;
const [SAT, SUN, MON] = ["2026-11-21", "2026-11-22", "2026-11-23"] as const;
const slot = (date: string, hour: number, durationMin = 60): Slot => ({ date, startMin: hour * 60, durationMin });

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
  db = planDb();
  createClient.mockImplementation(async () => db.client);
});
afterEach(() => void vi.useRealTimers());

const WEEK: WeekForm = {
  kind: "week",
  days: [SAT, SUN, MON],
  fixed: [0, 0, 0],
  items: [
    { name: "Makieta", detail: "termin w piątek", slots: [slot(SAT, 6), slot(SAT, 7)] },
    { name: "Spacer", detail: "", slots: [slot(SUN, 6), slot(SUN, 7)] },
    { name: "Czytanie", detail: "", slots: [slot(MON, 6), slot(MON, 7)] },
  ],
};
let cards = 0;
const store = async (form: PlanForm = WEEK) => (await storePlan(supabase(), USER, form, { id: uid(`plan${++cards}`), conversationId: "c1", messageId: "m1" })).id;
const planned = () => db.occurrences(SAT, MON).filter((o) => /^(Makieta|Spacer|Czytanie)/.test(o));

describe("a made plan", () => {
  it("is saved only after the click, without the unticked item and with the swapped one, and goes back as a whole", async () => {
    const before = db.plan();
    const id = await store();
    expect(db.plan()).toEqual(before);
    const [view] = await loadConversationChanges(supabase(), USER, "c1");
    expect(view).toMatchObject({ state: "open", canUndo: false, plan: { picks: null, card: { kind: "week" } } });
    expect(await applyPlan(id, { off: [2], swaps: { "0": 1 } })).toMatchObject({
      ok: true,
      change: { state: "applied", canUndo: true, card: { rows: [["Tydzień 21–23.11", "", "2 bloki"]] }, plan: { picks: { off: [2], swaps: { "0": 1 } } } },
    });
    expect(planned()).toEqual(["Makieta 2026-11-21 7:00 60", "Spacer 2026-11-22 6:00 60"]);
    expect(await undoChange(id)).toMatchObject({ ok: true, change: { state: "undone" } });
    expect(db.plan()).toEqual(before);
  });

  it.each([["a project", () => bigWeek, uid("project0")], ["weights", () => gym(1), template(0)]])("with %s gives the browser no ids", async (_, form, id) => {
    await store(form());
    expect(JSON.stringify((await loadRow(supabase(), USER, uid(`plan${cards}`)))!.card)).toContain(id);
    const shown = JSON.stringify(await loadConversationChanges(supabase(), USER, "c1"));
    for (const hidden of [id, uid("exercise0-0"), "projectId", "templateId", "weights"]) expect(shown).not.toContain(hidden);
  });

  it("a training plan is refused when Sport may not be changed", async () => {
    const id = await store(gym(1));
    db.tables.assistant_settings[0].change_modules = ["calendar", "habits", "projects"];
    const before = db.plan();
    expect(await applyPlan(id, { off: [], swaps: {} })).toMatchObject({ ok: false, message: expect.stringContaining("Ustawieniach"), change: { state: "open" } });
    expect(db.plan()).toEqual(before);
  });

  it("can be saved again after undoing, with other picks", async () => {
    const id = await store();
    await applyPlan(id, { off: [], swaps: {} });
    await undoChange(id);
    expect(await applyPlan(id, { off: [0], swaps: { "2": 1 } })).toMatchObject({ ok: true });
    expect(planned()).toEqual(["Spacer 2026-11-22 6:00 60", "Czytanie 2026-11-23 7:00 60"]);
  });

  it("stops at a block that came into the time of an item meanwhile, names it and changes nothing", async () => {
    const id = await store();
    db.all("blocks").push({ id: uid("Wizyta"), user_id: USER, title: "Wizyta", category_id: null, note: null, start_local: `${SUN}T06:30:00`, duration_min: 30, timezone: "Europe/Warsaw", recurrence: null, remind: false, created_at: "2026-11-01T10:00:00+00:00", updated_at: "2026-11-01T10:00:00+00:00" });
    const before = db.plan();
    expect(await applyPlan(id, { off: [], swaps: {} })).toMatchObject({ ok: false, message: expect.stringContaining("Wizyta"), change: { state: "open", canUndo: false } });
    expect(db.plan()).toEqual(before);
    // The other time of the same item is free
    expect(await applyPlan(id, { off: [], swaps: { "1": 1 } })).toMatchObject({ ok: true });
  });

  it("is refused for another user, without the permission, with picks that do not fit and after 30 days", async () => {
    const id = await store();
    const other = { ...db.client, auth: { getUser: async () => ({ data: { user: { id: uid("other") } } }) } };
    createClient.mockImplementation(async () => other);
    expect(await applyPlan(id, { off: [], swaps: {} })).toMatchObject({ ok: false, change: null });
    expect(await loadLastPlan(supabase(), uid("other"), "c1", ["calendar"])).toBeNull();
    createClient.mockImplementation(async () => db.client);
    for (const picks of [{ off: [0, 1, 2], swaps: {} }, { off: [9], swaps: {} }, { off: [], swaps: { "0": 5 } }] as MenuPicks[]) expect(await applyPlan(id, picks)).toMatchObject({ ok: false });
    db.tables.assistant_settings[0].change_modules = ["sport"];
    expect(await applyPlan(id, { off: [], swaps: {} })).toMatchObject({ ok: false, message: expect.stringContaining("Ustawieniach") });
    db.tables.assistant_settings[0].change_modules = ["calendar"];
    db.all("assistant_changes")[0].ops = [];
    expect(await applyPlan(id, { off: [], swaps: {} })).toMatchObject({ ok: false, message: expect.stringContaining("30 dni") });
    expect(planned()).toEqual([]);
  });

  it("two clicks save it once", async () => {
    const id = await store();
    await Promise.all([applyPlan(id, { off: [], swaps: {} }), applyPlan(id, { off: [], swaps: {} })]);
    expect(planned()).toHaveLength(3);
  });

  it("is the last plan of the conversation for the next question, and is told with its days and reasons", async () => {
    await store();
    const last = (allowed: SourceKey[], conversation = "c1") => loadLastPlan(supabase(), USER, conversation, allowed);
    // Nobody knows what a plan without its answer was made of
    expect(await last(["calendar", "projects"])).toBeNull();
    db.all("assistant_messages").push({ id: "m1", user_id: USER, sources: ["calendar", "projects"] });
    expect(await last(["calendar", "projects", "sport"])).toEqual({ form: WEEK, picks: null, sources: ["calendar", "projects"] });
    expect(await last(["calendar"])).toBeNull();
    expect(await last(["calendar", "projects"], "c2")).toBeNull();
    expect(describePlan(WEEK).split("\n")).toEqual(["sob. 21.11 (2026-11-21) 6:00–7:00 Makieta: termin w piątek", "niedz. 22.11 (2026-11-22) 6:00–7:00 Spacer", "pon. 23.11 (2026-11-23) 6:00–7:00 Czytanie"]);
    // What a corrected plan has to repeat
    expect(describePlan({ ...gym(1), sport: "run", unit: "km", weights: undefined, items: [{ name: "Długi bieg", detail: "spokojnie", slots: [slot(SAT, 6)], week: 1, load: 8.5, run: { km: 8.5, runKind: "long" } }] })).toBe("sob. 21.11 (2026-11-21) 6:00–7:00 Długi bieg 8,5 km (tydzień 1): spokojnie");
    expect(describePlan(bigWeek)).toContain("Blok numer 0 (blok projektu)");
    expect(describePlan(WEEK, { off: [1], swaps: { 0: 1 } })).not.toContain("Spacer");
    expect(describePlan(WEEK, { off: [1], swaps: { 0: 1 } })).toContain("7:00–8:00 Makieta");
  });

  it("a saved plan is told to the next question as saved, with what was picked, and after undoing as a draft again", async () => {
    const id = await store();
    db.all("assistant_messages").push({ id: "m1", user_id: USER, sources: ["calendar"] });
    const told = async () => {
      const last = (await loadLastPlan(supabase(), USER, "c1", ["calendar"]))!;
      return describeLastPlan(last.form, last.picks);
    };
    const SAVED = "już zapisany; pojedyncze rzeczy zmieniaj przez change";
    expect(await told()).toContain("6:00–7:00 Spacer");
    expect(await told()).not.toContain(SAVED);
    await applyPlan(id, { off: [1], swaps: { "0": 1 } });
    expect(await told()).toContain(SAVED);
    expect(await told()).toContain("7:00–8:00 Makieta");
    expect(await told()).not.toContain("Spacer");
    await undoChange(id);
    expect(await told()).not.toContain(SAVED);
    expect(await told()).toContain("Spacer");
  });

  it("is told in the history with its items and its state", async () => {
    const id = await store();
    const told = async () => {
      const changes = await loadConversationChanges(supabase(), USER, "c1");
      return withChanges([{ id: "m1", role: "assistant", text: "Oto plan.", status: "done", sources: [] }], changes, () => "17.11")[0].text;
    };
    expect(await told()).toMatch(/Makieta.*Spacer.*Czytanie.*czeka na decyzję/);
    await applyPlan(id, { off: [1], swaps: { 0: 1 } });
    const line = await told();
    expect(line).toMatch(/7:00–8:00 Makieta.*Czytanie.*zrobione\)$/);
    expect(line).not.toContain("Spacer");
  });
});

describe("a made training with a workout that is already done", () => {
  const RUNS: TrainingForm = {
    kind: "training", sport: "run", unit: "km", from: SAT, fixed: [0, 0, 0, 0],
    items: ["2026-11-24", "2026-12-01", "2026-12-08"].map((date, i) => ({ name: `Bieg ${i + 1}`, detail: "", slots: [slot(date, 6)], week: i + 1, load: 5, run: { km: 5, runKind: "easy" as const } })),
  };
  const GYM: TrainingForm = {
    kind: "training", sport: "gym", unit: "kg", from: FRI, fixed: [0, 0, 0, 0], weights: { [uid("Klatka")]: { [uid("press")]: [60, 62.5, 65, 55] } },
    items: [FRI, "2026-11-27"].map((date, i) => ({ name: "Klatka", detail: "", slots: [slot(date, 17)], week: i + 1, load: 960, gym: { templateId: uid("Klatka") } })),
  };
  const ALL = { off: [], swaps: {} };
  const madeOn = (date: string) => db.all("sport_sessions").find((s) => String(s.start_local).startsWith(date));
  async function saved(form: TrainingForm) {
    const id = await store(form);
    expect(await applyPlan(id, ALL)).toMatchObject({ ok: true });
    return id;
  }

  it("a finished run is asked about first, and then stays while the others go back", async () => {
    const id = await saved(RUNS);
    madeOn("2026-11-24")!.completed = true;
    const before = db.plan();
    const asked = "Trening „Bieg 1” jest już zapisany jako zrobiony. Reszta wróci.";
    expect(await undoChange(id)).toMatchObject({ ok: false, message: asked, conflict: asked, change: { state: "applied", canUndo: true } });
    expect(db.plan()).toEqual(before);
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: true, change: { state: "undone", note: "Bez zmian zostało: Trening „Bieg 1” jest już zapisany jako zrobiony." } });
    expect(["2026-11-24", "2026-12-01", "2026-12-08"].map((date) => madeOn(date) !== undefined)).toEqual([true, false, false]);
  });

  it("typed reps keep their gym workout, and the other days are the template's own again", async () => {
    const id = await saved(GYM);
    const kept = madeOn(FRI)!;
    db.all("gym_sets").find((s) => s.session_id === kept.id)!.reps = 8;
    expect(await undoChange(id)).toMatchObject({ ok: false, conflict: expect.stringMatching(/ma już wpisane serie.*Reszta wróci/) });
    expect(await undoChange(id, { force: true })).toMatchObject({ ok: true, change: { note: expect.stringContaining("Bez zmian zostało: Trening „Klatka”") } });
    expect(madeOn("2026-11-27")).toBeUndefined();
    expect(db.all("gym_sets").map((s) => [s.session_id, s.weight_kg, s.reps])).toEqual([[kept.id, 60, 8], [kept.id, 60, null]]);
  });

  it("with every workout finished there is nothing to undo, also when the person insists", async () => {
    const id = await saved(RUNS);
    for (const { slots } of RUNS.items) madeOn(slots[0].date)!.completed = true;
    const before = db.plan();
    const result = await undoChange(id, { force: true });
    expect(result).toMatchObject({ ok: false, message: expect.stringContaining("jest już zapisany jako zrobiony"), change: { state: "applied" } });
    expect(result).not.toHaveProperty("conflict");
    expect(db.plan()).toEqual(before);
  });

  it.each([["run", RUNS, "2026-11-24", "„Bieg"], ["gym workout", GYM, FRI, "„Klatka” jest już w planie"]])("a finished %s that stayed is not added again with the draft", async (_, form, date, reason) => {
    const id = await saved(form);
    madeOn(date)!.completed = true;
    await undoChange(id, { force: true });
    const before = db.plan();
    expect(await applyPlan(id, ALL)).toMatchObject({ ok: false, message: expect.stringContaining(reason), change: { state: "undone" } });
    expect(db.plan()).toEqual(before);
    expect(await applyPlan(id, { off: [0], swaps: {} })).toMatchObject({ ok: true });
    expect(db.all("sport_sessions").filter((s) => String(s.start_local).startsWith(date))).toHaveLength(1);
  });

  it("a day that is over stops the save with the name and the day of the item", async () => {
    const id = await store(RUNS);
    vi.setSystemTime(new Date("2026-11-25T07:00:00Z"));
    expect(await applyPlan(id, ALL)).toMatchObject({ ok: false, message: expect.stringContaining("„Bieg 1”, wt. 24.11: teraz jest 8:00, więc ta godzina już minęła.") });
  });
});

const template = (n: number) => uid(`template${n}`);
const exercises = (n: number) => Object.fromEntries(Array.from({ length: 8 }, (_, i) => [uid(`exercise${n}-${i}`), [60, 62.5, 65, 55]]));
function gym(templates: number): TrainingForm {
  return {
    kind: "training",
    sport: "gym",
    unit: "kg",
    from: SAT,
    fixed: [0, 0, 0, 0],
    weights: Object.fromEntries(Array.from({ length: templates }, (_, n) => [template(n), exercises(n)])),
    items: Array.from({ length: 20 }, (_, i) => ({ name: `Trening siłowy ${i % templates}`, detail: "", slots: [slot("2026-11-23", 18), slot("2026-11-24", 18)], week: (i % 4) + 1, load: 4000, gym: { templateId: template(i % templates) } })),
  };
}
const bigWeek: WeekForm = { ...WEEK, items: Array.from({ length: 14 }, (_, i) => ({ name: `Blok numer ${i}`, detail: "bo termin w piątek i trzeba zacząć wcześniej", slots: [slot(SAT, 6), slot(SAT, 7)], projectId: uid(`project${i}`) })) };

describe("the size of a made plan in its row", () => {
  it.each([["14 blocks", bigWeek], ["20 gym workouts of 8 exercises on 4 templates", gym(4)], ["20 gym workouts of 8 exercises, each on its own template", gym(20)]])("%s fits in 20 000 bytes with the margin", async (_, form) => {
    expect(fitsInRow(form)).toBe(true);
    const row = (await loadRow(supabase(), USER, await store(form)))!;
    // jsonb writes a space after every ":" and ","
    const sizes = [row.card, row.ops].map((value) => Buffer.byteLength(JSON.stringify(value)) * 1.15);
    expect(Math.max(...sizes)).toBeLessThan(20_000);
  });

  it("is refused when it does not fit", () => {
    const long = "x".repeat(2000);
    expect(fitsInRow({ ...bigWeek, items: bigWeek.items.map((item) => ({ ...item, detail: long })) })).toBe(false);
  });
});
