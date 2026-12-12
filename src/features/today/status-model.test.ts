import { describe, expect, it } from "vitest";
import type { Occurrence } from "@/features/calendar/occurrences";
import type { HabitBlockItem } from "@/features/habits/block-items";
import type { TaskRow } from "@/features/tasks/model";
import {
  POWODY,
  buildTodayBlocks,
  occurrenceStatus,
  pendingBlocks,
  suggestion,
  type BlockStatusRow,
  type TodayBlock,
} from "./status-model";

const DZIS = "2026-12-08";
const CTX = { today: DZIS, nowMin: 16 * 60 + 20, since: "2026-12-01" };
const BLOK = { day: DZIS, startMin: 16 * 60, durationMin: 60, tasksDone: 0, tasksTotal: 0 };

const wiersz = (o: Partial<BlockStatusRow>): BlockStatusRow => ({
  blockId: "b1",
  date: DZIS,
  status: null,
  reason: null,
  moves: 0,
  movedAt: null,
  decidedAt: null,
  ...o,
});

describe("occurrenceStatus", () => {
  it("dziś 16:00–17:00 o 16:20 bez wiersza → running", () => {
    expect(occurrenceStatus(BLOK, undefined, CTX)).toBe("running");
  });

  it("o 17:00 → pending (nie potwierdza się samo)", () => {
    expect(occurrenceStatus(BLOK, undefined, { ...CTX, nowMin: 17 * 60 })).toBe("pending");
  });

  it("przed startem dziś i jutro → planned", () => {
    expect(occurrenceStatus(BLOK, undefined, { ...CTX, nowMin: 15 * 60 })).toBe("planned");
    expect(occurrenceStatus({ ...BLOK, day: "2026-12-09" }, undefined, CTX)).toBe("planned");
  });

  it("wiersz z decyzją wygrywa nawet w trakcie bloku", () => {
    expect(occurrenceStatus(BLOK, wiersz({ status: "done" }), CTX)).toBe("done");
    expect(occurrenceStatus(BLOK, wiersz({ status: "missed", reason: "tired" }), CTX)).toBe("missed");
  });

  it("wiersz bez decyzji (samo przeniesienie) nie zmienia statusu", () => {
    const przeniesiony = wiersz({ moves: 1, movedAt: "2026-12-07T10:00:00Z" });
    expect(occurrenceStatus(BLOK, przeniesiony, CTX)).toBe("running");
    expect(occurrenceStatus({ ...BLOK, day: "2026-12-07" }, przeniesiony, CTX)).toBe("pending");
  });

  it("dzień przed granicą: status pochodny jak blockStatus", () => {
    const stary = { ...BLOK, day: "2026-11-30", tasksTotal: 3 };
    expect(occurrenceStatus(stary, undefined, CTX)).toBe("missed");
    expect(occurrenceStatus({ ...stary, tasksDone: 1 }, undefined, CTX)).toBe("done");
    expect(occurrenceStatus({ ...stary, tasksTotal: 0 }, undefined, CTX)).toBe("done");
  });

  it("dzień przed granicą, ale z decyzją → decyzja", () => {
    const stary = { ...BLOK, day: "2026-11-30", tasksTotal: 3, tasksDone: 3 };
    expect(occurrenceStatus(stary, wiersz({ status: "missed" }), CTX)).toBe("missed");
  });

  it("dzień = granica bez wiersza → pending", () => {
    expect(occurrenceStatus({ ...BLOK, day: "2026-12-01" }, undefined, CTX)).toBe("pending");
  });

  it("granica to data UTC, dziś to data w strefie profilu: blok z dziś po północy lokalnej, gdy granica = dziś (UTC wczoraj), jest pending", () => {
    // Migracja 7.12 o 23:30 UTC = 8.12 00:30 w Warszawie: granica 2026-12-07, a dziś lokalnie 8.12
    const ctx = { today: DZIS, nowMin: 23 * 60, since: "2026-12-07" };
    expect(occurrenceStatus({ ...BLOK, day: "2026-12-07", tasksTotal: 2 }, undefined, ctx)).toBe("pending");
    expect(occurrenceStatus({ ...BLOK, day: "2026-12-06", tasksTotal: 2 }, undefined, ctx)).toBe("missed");
    // Granica „w przyszłości” względem lokalnego dziś (strefa za UTC): dzisiejszy blok jest jeszcze pochodny
    const zachod = { today: "2026-12-07", nowMin: 20 * 60, since: DZIS };
    expect(occurrenceStatus({ ...BLOK, day: "2026-12-07" }, undefined, zachod)).toBe("done");
  });

  it("blok 23:00–23:59 o 23:59 tego dnia → pending", () => {
    const pozny = { ...BLOK, startMin: 23 * 60, durationMin: 59 };
    expect(occurrenceStatus(pozny, undefined, { ...CTX, nowMin: 23 * 60 + 58 })).toBe("running");
    expect(occurrenceStatus(pozny, undefined, { ...CTX, nowMin: 23 * 60 + 59 })).toBe("pending");
  });
});

const wystapienie = (o: Partial<Occurrence>): Occurrence => ({
  key: `b1:${DZIS}`,
  blockId: "b1",
  date: DZIS,
  startMin: 600,
  durationMin: 60,
  title: "Nauka",
  categoryId: "c1",
  note: null,
  remind: false,
  recurring: false,
  recurrence: null,
  modified: false,
  ...o,
});

const zadanie = (o: Partial<TaskRow>): TaskRow =>
  ({
    id: "t",
    user_id: "u1",
    title: "z",
    done: false,
    due_date: null,
    block_id: "b1",
    occurrence_date: DZIS,
    position: 0,
    ...o,
  }) as TaskRow;

describe("buildTodayBlocks", () => {
  it("wystąpienie serii przeniesione na jutro: wiersz po kluczu, postęp z oryginalnej daty", () => {
    const wczoraj = "2026-12-07";
    const jutro = "2026-12-09";
    const bloki = buildTodayBlocks({
      occurrences: [
        wystapienie({ key: `b1:${wczoraj}`, date: jutro, recurring: true, modified: true }),
      ],
      tasks: [
        zadanie({ id: "z1", occurrence_date: wczoraj, due_date: jutro, done: true }),
        zadanie({ id: "z2", occurrence_date: wczoraj, due_date: jutro }),
        zadanie({ id: "z3", occurrence_date: jutro }),
      ],
      statuses: [
        wiersz({ date: wczoraj, moves: 1, movedAt: "2026-12-07T18:00:00Z" }),
        wiersz({ date: jutro, status: "done", decidedAt: "x" }),
      ],
      today: DZIS,
      nowMin: 600,
      since: "2026-12-01",
    });
    expect(bloki).toEqual<TodayBlock[]>([
      {
        key: `b1:${wczoraj}`,
        blockId: "b1",
        origDate: wczoraj,
        day: jutro,
        startMin: 600,
        durationMin: 60,
        title: "Nauka",
        categoryId: "c1",
        tasksDone: 1,
        tasksTotal: 2,
        habitsDone: 0,
        habitsTotal: 0,
        status: "planned",
        reason: null,
        moves: 1,
        movedAt: "2026-12-07T18:00:00Z",
        decidedAt: null,
      },
    ]);
  });

  it("niezrobione z powodem i bez wiersza", () => {
    const [z, bez] = buildTodayBlocks({
      occurrences: [
        wystapienie({ key: "b1:2026-12-07", date: "2026-12-07" }),
        wystapienie({ key: "b2:2026-12-07", blockId: "b2", date: "2026-12-07" }),
      ],
      tasks: [],
      statuses: [wiersz({ date: "2026-12-07", status: "missed", reason: "no_time", decidedAt: "x" })],
      today: DZIS,
      nowMin: 0,
      since: "2026-12-01",
    });
    expect([z.status, z.reason, z.decidedAt]).toEqual(["missed", "no_time", "x"]);
    expect([bez.status, bez.reason, bez.moves, bez.movedAt]).toEqual(["pending", null, 0, null]);
  });

  it("nawyk nie zmienia statusu ani podpowiedzi bloku", () => {
    // Sprzed granicy historii status wynika z zadań: 0/2 to „niezrobione”, choć nawyk jest odhaczony
    const dzien = "2026-11-30";
    const wejscie = {
      occurrences: [wystapienie({ key: `b1:${dzien}`, date: dzien })],
      tasks: [
        zadanie({ id: "z1", occurrence_date: dzien }),
        zadanie({ id: "z2", occurrence_date: dzien }),
      ],
      statuses: [],
      today: DZIS,
      nowMin: 600,
      since: "2026-12-01",
    };
    const nawyk = { habit: { id: "h1" }, date: dzien, done: true, canToggle: true } as HabitBlockItem;
    const [bez] = buildTodayBlocks(wejscie);
    const [z] = buildTodayBlocks({ ...wejscie, habitItems: new Map([[`b1:${dzien}`, [nawyk]]]) });
    expect(z).toEqual({ ...bez, habitsDone: 1, habitsTotal: 1 });
    expect(z.status).toBe("missed");
    expect(suggestion(z)).toEqual(suggestion(bez));
  });
});

const blok = (o: Partial<TodayBlock>): TodayBlock => ({
  key: "k",
  blockId: "b",
  origDate: DZIS,
  day: DZIS,
  startMin: 0,
  durationMin: 60,
  title: "t",
  categoryId: null,
  tasksDone: 0,
  tasksTotal: 0,
  habitsDone: 0,
  habitsTotal: 0,
  status: "pending",
  reason: null,
  moves: 0,
  movedAt: null,
  decidedAt: null,
  ...o,
});

describe("pendingBlocks", () => {
  it("dziś i wczoraj, dzień malejąco, start rosnąco; inne statusy i starsze (też sprzed 3 dni) pominięte", () => {
    const lista = [
      blok({ key: "wczoraj 8", day: "2026-12-07", startMin: 480 }),
      blok({ key: "dziś 16", startMin: 960 }),
      blok({ key: "8 dni temu", day: "2026-11-30" }),
      blok({ key: "3 dni temu", day: "2026-12-05" }),
      blok({ key: "dziś 13", startMin: 780 }),
      blok({ key: "zrobiony", status: "done" }),
      blok({ key: "trwa", status: "running" }),
    ];
    expect(pendingBlocks(lista, DZIS).map((b) => b.key)).toEqual(["dziś 13", "dziś 16", "wczoraj 8"]);
  });
});

describe("suggestion", () => {
  it.each([
    [0, 0, { verdict: "zrobiony", detail: "blok bez zadań", pick: "done" }],
    [2, 3, { verdict: "zrobiony", detail: "2 z 3 zadań odhaczone", pick: "done" }],
    [3, 3, { verdict: "zrobiony", detail: "3 z 3 zadań odhaczone", pick: "done" }],
    [1, 1, { verdict: "zrobiony", detail: "1 z 1 zadania odhaczone", pick: "done" }],
    [2, 4, { verdict: "przenieś resztę", detail: "2 z 4 zadań zostały", pick: "move" }],
    [1, 2, { verdict: "przenieś resztę", detail: "1 z 2 zadań zostały", pick: "move" }],
    [1, 3, { verdict: "częściowo", detail: "1 z 3 zadań", pick: "move" }],
    [0, 1, { verdict: "niezrobiony", detail: "0 z 1 zadania", pick: "missed" }],
    [0, 5, { verdict: "niezrobiony", detail: "0 z 5 zadań", pick: "missed" }],
  ] as const)("(%i, %i)", (d, t, oczekiwane) => {
    expect(suggestion({ tasksDone: d, tasksTotal: t })).toEqual(oczekiwane);
  });

  it("progi: 3d ≥ 2t to zrobiony (4 z 6), tuż poniżej przenieś resztę (3 z 5)", () => {
    expect(suggestion({ tasksDone: 4, tasksTotal: 6 }).verdict).toBe("zrobiony");
    expect(suggestion({ tasksDone: 3, tasksTotal: 5 }).verdict).toBe("przenieś resztę");
    expect(suggestion({ tasksDone: 2, tasksTotal: 5 }).verdict).toBe("częściowo");
  });
});

describe("POWODY", () => {
  it("cztery powody w kolejności z makiety", () => {
    expect(Object.entries(POWODY)).toEqual([
      ["no_time", "Brak czasu"],
      ["tired", "Zmęczenie"],
      ["unexpected", "Coś wypadło"],
      ["forgot", "Zapomniałem"],
    ]);
  });
});
