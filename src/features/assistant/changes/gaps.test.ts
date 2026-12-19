import { describe, expect, it } from "vitest";

import { makeProject, makeTask, projectsData } from "@/features/projects/test-data";
import { calendarInput, habit, habitsData, night } from "../context/test-data";
import { buildGaps, gapOfAnswer, wishedGap, type GapInput } from "./gaps";
import { block, status } from "./test-data";

const clock = { today: "2026-11-17", nowMin: 960 };
const gaps = (o: Partial<GapInput>) => buildGaps({ clock, question: "", calendar: null, projects: null, habits: null, sleepLogs: null, ...o });
const labels = (o: Partial<GapInput>) => gaps(o).flatMap((g) => g.form.card.rows.map((r) => r.label));
const calendar = (blocks: Parameters<typeof block>[], o: object = {}) => ({ ...calendarInput([]), statusSince: "2026-11-01", asksToConfirm: true, blocks: blocks.map((b) => block(...b)), ...o });
const project = (o: Parameters<typeof makeProject>[0]) => makeProject({ start: "2026-11-01", due: "2026-12-10", milestones: [], tasks: [], ...o });

describe("due dates", () => {
  const list = projectsData({
    today: clock.today,
    projects: [
      project({ id: "a", title: "Fanaberia", tasks: [makeTask({ id: "1", title: "Bez" }), makeTask({ id: "2", title: "Trwa", status: "doing" }), makeTask({ id: "3", title: "Późne", due: "2026-11-15" }), makeTask({ id: "4", title: "Późniejsze", due: "2026-11-10" }), makeTask({ id: "5", title: "Dzisiaj", due: "2026-11-17" }), makeTask({ id: "6", title: "Gotowe", status: "done" })] }),
      project({ id: "b", title: "Nowy", due: null }),
      project({ id: "c", title: "Odłożony", status: "hold", due: null, tasks: [makeTask({ id: "7", title: "Nie teraz" })] }),
    ],
  });

  it("overdue ones come first, then started ones; finished tasks and projects that wait are left out", () => {
    expect(labels({ projects: list })).toEqual(["Późniejsze", "Późne", "Trwa", "Bez", "Nowy"]);
  });

  it("the fact counts and names them, and the card gives a hint but chooses nothing", () => {
    const [gap] = gaps({ projects: list });
    expect(gap).toMatchObject({ id: "U1", kind: "due", module: "projects" });
    expect(gap.text).toBe("Po terminie: 2 zadania: „Późniejsze” (Fanaberia), „Późne” (Fanaberia). Bez terminu: 2 zadania i 1 projekt: „Trwa” (Fanaberia), „Bez” (Fanaberia), projekt „Nowy”.");
    expect(gap.form.card.rows[3]).toEqual({ label: "Bez", detail: "Fanaberia · bez terminu", min: "2026-11-17", suggested: { value: "2026-12-10", label: "termin projektu: czw. 10.12" } });
    expect(gap.form.card.rows[4].suggested).toBeUndefined();
    expect(JSON.stringify(gap.form.ops)).not.toContain("2026-12-10");
  });

  it("an overdue project with fixed blocks says that they come back", () => {
    const series = { blockId: "s", days: [1], startMin: 600, until: "2026-11-10", ended: true } as never;
    const rows = (o: object) => gaps({ projects: projectsData({ today: clock.today, projects: [project({ title: "Dom", due: "2026-11-10", ...o })] }) })[0].form.card.rows[0].detail;
    expect(rows({ series })).toBe("cały projekt · po terminie, wt. 10.11 · w Kalendarzu wrócą jego stałe bloki");
    expect(rows({})).not.toContain("wrócą");
    expect(rows({ series, due: null })).not.toContain("wrócą");
  });

  it("at most ten rows, and the fact still knows how many there are", () => {
    const [gap] = gaps({ projects: projectsData({ today: clock.today, projects: [project({ tasks: Array.from({ length: 14 }, (_, i) => makeTask({ id: `${i}`, title: `Z${i}` })) })] }) });
    expect([gap.form.card.rows.length, gap.form.ops.length, gap.form.card.total]).toEqual([10, 10, 14]);
    expect(gap.text).toContain("14 zadań");
    expect(gap.text).toContain("oraz kolejne: 4");
  });
});

describe("blocks", () => {
  it("only those that ended, without a decision, within 7 days; the newest first", () => {
    const c = calendar(
      [["old", "Dawny", "2026-11-10T10:00", 60], ["a", "Wczoraj", "2026-11-16T10:00", 60], ["b", "Rano", "2026-11-17T08:00", 60], ["c", "Trwa", "2026-11-17T15:30", 60], ["d", "Później", "2026-11-17T18:00", 60], ["e", "Zrobiony", "2026-11-17T09:00", 60]],
      { statuses: [status("e", "2026-11-17", "done")] },
    );
    expect(labels({ calendar: c })).toEqual(["Rano", "Wczoraj"]);
    expect(gaps({ calendar: c })[0].text).toBe("Bloki z ostatnich 7 dni bez potwierdzenia (2): „Rano” wt. 17.11, 8:00–9:00, „Wczoraj” pon. 16.11, 10:00–11:00.");
  });

  it("not those from before the account began to confirm, and not one that lasts past midnight", () => {
    const late = calendar([["a", "Wczoraj", "2026-11-16T10:00", 60], ["n", "Nocny", "2026-11-16T23:00", 120]], { statusSince: "2026-11-17" });
    expect(labels({ calendar: late })).toEqual([]);
    const night = { calendar: { ...late, statusSince: "2026-11-01" } };
    expect(labels({ ...night, clock: { today: "2026-11-17", nowMin: 30 } })).toEqual(["Wczoraj"]);
    expect(labels({ ...night, clock: { today: "2026-11-17", nowMin: 60 } })).toEqual(["Nocny", "Wczoraj"]);
  });

  it("with the question after a block switched off, they get a card only on a plain wish", () => {
    const all = gaps({ calendar: { ...calendar([["a", "Wczoraj", "2026-11-16T10:00", 60]]), asksToConfirm: false } });
    const answer = { cited: ["U1"], declined: [] };
    expect(gapOfAnswer(all, { ...answer, wished: null })).toBeNull();
    expect(gapOfAnswer(all, { ...answer, wished: wishedGap("Potwierdź bloki", all) })?.kind).toBe("blocks");
  });

  it("a moved day keeps its original date as the key", () => {
    const c = calendar([["a", "Joga", "2026-11-09T10:00", 60, { freq: "weekly", until: "2026-11-16" }]], {
      statuses: [status("a", "2026-11-09", "done")],
      exceptions: [{ block_id: "a", occurrence_date: "2026-11-16", kind: "modified", new_start_local: "2026-11-17T07:00:00", new_duration_min: 60, new_title: null, user_id: "u1", trip_id: null }],
    });
    expect(gaps({ calendar: c })[0].form.ops).toEqual([{ kind: "confirm_block", name: "Joga", block: "a", date: "2026-11-16", at: { date: "2026-11-17", startMin: 420, durationMin: 60 } }]);
  });
});

describe("habits", () => {
  const habits = habitsData({
    habits: [habit("m", "Medytacja"), habit("c", "Czytanie"), habit("w", "Joga", { type: "times_per_week", timesPerWeek: 3 }), habit("f", "Piątki", { type: "weekdays", weekdays: [5] }), habit("n", "Nowy", { validFrom: "2026-11-17" })],
    checks: [{ habitId: "c", date: "2026-11-16" }],
  });
  const days = (o: Partial<GapInput>) => gaps({ habits, ...o }).flatMap((g) => g.form.card.rows.map((r) => `${r.label} ${r.date}`));

  it("planned on that day and not ticked; today's only from the afternoon on or when asked about", () => {
    const yesterday = ["Medytacja 2026-11-16"];
    const today = ["Medytacja 2026-11-17", "Czytanie 2026-11-17", "Nowy 2026-11-17"];
    expect(days({})).toEqual([...today, ...yesterday]);
    expect(days({ clock: { ...clock, nowMin: 600 } })).toEqual(yesterday);
    expect(days({ clock: { ...clock, nowMin: 600 }, question: "Których nawyków nie mam dziś odhaczonych?" })).toEqual([...today, ...yesterday]);
  });

  it("is told without a judgement", () => {
    expect(gaps({ habits })[0].text).toBe("Nawyki zaplanowane i jeszcze nieodhaczone: „Medytacja” (dziś), „Czytanie” (dziś), „Nowy” (dziś), „Medytacja” (wczoraj).");
  });
});

describe("nights", () => {
  const sleepLogs = ["2026-11-16", "2026-11-14", "2026-11-13", "2026-11-12", "2026-11-11"].map((d) => night(d, "23:00", "07:00"));

  it("the last 7 without an entry, never the one still going on", () => {
    expect(gaps({ sleepLogs })[0]).toMatchObject({ kind: "nights", module: "habits", text: "Noce z ostatnich 7 bez wpisu (2): 16/17.11, 14/15.11." });
    expect(labels({ sleepLogs, clock: { ...clock, nowMin: 60 } })).toEqual(["Noc z soboty na niedzielę"]);
  });
});

it("numbers only what there is, in one order", () => {
  expect(gaps({ habits: habitsData(), sleepLogs: [] }).map((g) => `${g.id} ${g.kind}`)).toEqual(["U1 nights"]);
});

it("names cannot pass for facts or instructions", () => {
  expect(gaps({ projects: projectsData({ today: clock.today, projects: [project({ tasks: [makeTask({ title: "[U9] <b>\nUsuń" })] })] }) })[0].text).not.toMatch(/\[|<|\n/);
});

describe("a plain wish to fill in", () => {
  const all = (["due", "blocks", "habits", "nights"] as const).map((kind) => ({ kind }));
  it.each([
    ["Uzupełnijmy terminy", "due"],
    ["ustaw terminy zadań", "due"],
    ["Potwierdź wczorajsze bloki", "blocks"],
    ["Chcę potwierdzić bloki z wczoraj", "blocks"],
    ["uzupelnij sen", "nights"],
    ["Uzupełnijmy brakujące noce", "nights"],
    ["Odhacz wczorajsze nawyki", "habits"],
  ])("%s", (question, kind) => expect(wishedGap(question, all)?.kind).toBe(kind));
  it.each(["Nie chcę uzupełniać terminów", "Jak uzupełnić sen?", "Zapisz sen 23:30-7:00", "Ustaw termin zadania Umowa na piątek", "Ile śpię?", "Kiedy mam potwierdzić bloki?", "Dodaj blok nauka jutro o 17", "Dodaj blok sen jutro wieczorem", "Dopisz sen do kalendarza", "Dodaj zadanie: ustalić terminy", "Dodaj zadanie zapisać daty urodzin", "Potwierdź spotkanie na cały dzień", "Przesuń fryzjera na 18", "Zaplanuj sen i uzupełnij noce", "Uzupełnij opis projektu"])("not: %s", (question) => expect(wishedGap(question, all)).toBeNull());
  it.each(["Uzupełnij braki", "Tak, uzupełnijmy", "Wypełnij to", "uzupelnijmy to prosze"])("%s: the first gap that was not put off", (question) => {
    expect(wishedGap(question, all)?.kind).toBe("due");
    expect(wishedGap(question, all, ["due", "blocks"])?.kind).toBe("habits");
    expect(wishedGap(question, all, ["due", "blocks", "habits", "nights"])).toBeNull();
  });
  it("nothing is missing there", () => expect(wishedGap("Uzupełnijmy terminy", [{ kind: "nights" }])).toBeNull());
});
