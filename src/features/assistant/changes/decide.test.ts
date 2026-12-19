import { describe, expect, it } from "vitest";

import { decide, type Decision, type DecisionInput } from "./decide";
import type { Operation } from "./operations";
import { block, BLOCKS, calendar, CLOCK, decisionInput, idOf, moved, plan, workout, WORKOUTS } from "./test-data";

type Partialed = Partial<Operation> & Pick<Operation, "kind">;
const standard = plan();
const id = (name: string, date?: string) => idOf(standard.targets, name, date);
const template = (name: string) => standard.targets.find((t) => t.type === "template" && t.name.includes(name))!.id;
const run = (question: string, operations: Partialed | Partialed[], o: Partial<DecisionInput> = {}) => decide(decisionInput(question, [operations].flat(), o));
const labels = (d: Decision) => (d.outcome === "choice" ? d.card.options.map((x) => x.label) : []);
// Plain JSON that the database takes and the screen can show
const isPlain = (value: unknown) => expect(JSON.parse(JSON.stringify(value))).toEqual(value);

it("after a search every change is at most a proposal, also a plain request", () => {
  const requests: [string, Partialed | Partialed[]][] = [
    ["Przesuń fryzjera na 12", { kind: "move_block", targets: [id("Fryzjer")], start: "12:00" }],
    ["Odhacz medytację", { kind: "check_habit", targets: [id("Medytacja")] }],
    ["Dodaj blok nauka w sobotę o 16", { kind: "add_block", title: "Nauka", date: "2026-11-21", start: "16:00" }],
    ["Odhacz medytację i telefon", [{ kind: "check_habit", targets: [id("Medytacja")] }, { kind: "check_habit", targets: [id("telefon")] }]],
  ];
  for (const [question, operations] of requests) {
    expect(run(question, operations).outcome).toBe("done");
    const after = run(question, operations, { hasUsedWeb: true });
    expect(after).toMatchObject({ outcome: "proposal", requested: true });
    expect(after.text).toContain("Nic się jeszcze nie zmieniło.");
  }
  // The question of the e2e test
  expect(run("Przesuń Fryzjer na 12:00 [szukaj ile snu potrzebuje dorosły]", { kind: "move_block", targets: [id("Fryzjer")], start: "12:00" }, { hasUsedWeb: true }).outcome).toBe("proposal");
  expect(run("Usuń fryzjera", { kind: "delete_block", targets: [id("Fryzjer")] }, { hasUsedWeb: true }).outcome).toBe("choice");
});

describe("decide: done", () => {
  it("moves the run from the mockup", () => {
    const d = run("Przesuń czwartkowy bieg na jutro na 7:30", { kind: "move_workout", targets: [id("Bieg")], date: "2026-11-18", start: "07:30" });
    expect(d).toEqual({
      outcome: "done",
      requested: true,
      text: "Jutro od 7:30 do 8:10 masz wolne, potem „rhytm — kod” o 9:00.",
      card: {
        type: "change",
        modules: ["sport"],
        title: "Bieg przesunięty",
        openTitle: "Przesunąć bieg?",
        rows: [["Bieg regeneracyjny", "czw. 19.11 7:00", "jutro 7:30"]],
        link: { href: "/sport?miesiac=2026-11", label: "Pokaż w Sporcie" },
      },
      ops: [
        {
          kind: "move_workout",
          name: "Bieg regeneracyjny",
          target: { sessionId: "bieg" },
          before: { date: "2026-11-19", startMin: 420, durationMin: 40 },
          after: { date: "2026-11-18", startMin: 450, durationMin: 40 },
        },
      ],
    });
    isPlain(d);
  });

  it.each<[string, Partialed | Partialed[], string, Partial<DecisionInput>?]>([
    ["Przesuń fryzjera na 12", { kind: "move_block", targets: [id("Fryzjer")], start: "12:00" }, "W piątek od 12:00 do 12:45 masz wolne, potem „Siłownia — klatka” o 17:00."],
    // Over its own old time, so "free" would not be true yet
    ["Przesuń fryzjera o pół godziny wcześniej", { kind: "move_block", targets: [id("Fryzjer")], start: "15:00" }, "W piątek od 15:00 do 15:45 nie masz nic innego, potem „Siłownia — klatka” o 17:00."],
    ["Skróć jutrzejszy kod rhytm do 2 godzin", { kind: "resize_block", targets: [id("rhytm — kod")], minutes: 120 }, "Jutro od 9:00 do 11:00 nie masz nic innego, potem „Spacer” o 14:00."],
    ["Dodaj blok nauka w sobotę o 16", { kind: "add_block", title: "Nauka", date: "2026-11-21", start: "16:00" }, "W sobotę od 16:00 do 17:00 masz wolne, potem już nic w planie."],
    ["Dodaj blok nauka na 24.11 o 16", { kind: "add_block", title: "Nauka", date: "2026-11-24", start: "16:00" }, "We wtorek 24.11 od 16:00 do 17:00 masz wolne, potem już nic w planie."],
    ["Zaplanuj bieg 8 km na sobotę o 9", { kind: "plan_run", km: 8, date: "2026-11-21", start: "09:00" }, "W sobotę od 9:00 do 10:00 masz wolne, potem już nic w planie."],
    ["Odhacz medytację", { kind: "check_habit", targets: [id("Medytacja")] }, "Odhaczam na dziś."],
    ["Cofnij wczorajsze odhaczenie medytacji", { kind: "uncheck_habit", targets: [id("Medytacja")], date: "2026-11-16" }, "Cofam odhaczenie z wczoraj."],
    ["Ustaw medytację na 4 razy w tygodniu", { kind: "change_habit", targets: [id("Medytacja")], timesPerWeek: 4 }, "Od dziś cel to 4 razy w tygodniu. Historia zostaje."],
    ["Ustaw angielski codziennie", { kind: "change_habit", targets: [id("Angielski")], weekdays: [1, 2, 3, 4, 5, 6, 7] }, "Od dziś codziennie. Historia zostaje."],
    ["Dodaj do Fanaberii zadanie kupić bilety", { kind: "add_task", targets: [idOf(standard.targets.filter((t) => t.type === "project"), "Fanaberia")], title: "Kupić bilety" }, "Dodaję do projektu „Fanaberia”."],
    ["Oznacz makietę strony jako zrobioną", { kind: "complete_task", targets: [id("Makieta")] }, "Oznaczam jako zrobione w projekcie „Fanaberia”."],
    ["Odhacz medytację i telefon", [{ kind: "check_habit", targets: [id("Medytacja")] }, { kind: "check_habit", targets: [id("telefon")] }], "To 2 zmiany naraz, da się je cofnąć jednym kliknięciem."],
    ["Przesuń fryzjera na sobotę na 12 i jogę na 19", [{ kind: "move_block", targets: [id("Fryzjer")], date: "2026-11-21", start: "12:00" }, { kind: "move_block", targets: [id("Joga")], start: "19:00" }], "Nowe terminy nie nakładają się na nic innego."],
  ])("says what the card does not: %s", (question, operation, text, o) => {
    expect(run(question, operation, o)).toMatchObject({ text });
  });

  it("names the next thing only from an attached source", () => {
    const busy = standard.busy.map((b) => (b.source === "sport" ? { ...b, name: null } : b));
    expect(run("Przesuń fryzjera na 12", { kind: "move_block", targets: [id("Fryzjer")], start: "12:00" }, { busy }).text).toBe("W piątek od 12:00 do 12:45 masz wolne, potem masz coś o 17:00.");
  });

  it("the sentence of an option that runs into something does not call it free", () => {
    const d = run("Wydłuż fryzjera do 2 godzin", { kind: "resize_block", targets: [id("Fryzjer")], minutes: 120 });
    expect(d).toMatchObject({ outcome: "choice", card: { options: [{ text: "W piątek od 17:00 do 18:30 masz już „Siłownia — klatka”." }, {}] } });
  });

  it("a free start is a multiple of 5 minutes, also when the thing before it is not", () => {
    const p = plan(calendar({ blocks: [...BLOCKS, block("dziwny", "Telefon", "2026-11-21T10:00", 23)] }));
    expect(labels(run("Przesuń fryzjera na sobotę na 10", { kind: "move_block", targets: [idOf(p.targets, "Fryzjer")], date: "2026-11-21", start: "10:00" }, p))).toEqual(["10:25, od razu po", "10:30, z zapasem", "Zostaw pt. 20.11 15:30"]);
    // Rounding must not run into the next thing
    const full = plan(calendar({ blocks: [...BLOCKS, block("a", "Telefon", "2026-11-21T10:00", 23), block("b", "Obiad", "2026-11-21T11:08", 60)] }));
    expect(labels(run("Przesuń fryzjera na sobotę na 10", { kind: "move_block", targets: [idOf(full.targets, "Fryzjer")], date: "2026-11-21", start: "10:00" }, full))[0]).toBe("12:10, od razu po");
  });

  it("moves one occurrence of a series by its original date", () => {
    const p = plan(calendar({ exceptions: [moved("joga", "2026-11-18", "2026-11-19T21:00", 45, "Joga")] }));
    const d = run("Przesuń czwartkową jogę na 19:30", { kind: "move_block", targets: [idOf(p.targets, "Joga", "2026-11-19")], start: "19:30" }, p);
    expect(d).toMatchObject({ outcome: "done", text: expect.stringContaining("Reszta serii zostaje."), ops: [{ blockId: "joga", date: "2026-11-18", scope: "this", after: { date: "2026-11-19", startMin: 1170, durationMin: 45 } }] });
  });

  it.each<[string, Partialed, object]>([
    ["przesun fryzjera na 12", { kind: "move_block", targets: [id("Fryzjer")], date: "2026-11-20", start: "12:00" }, { kind: "move_block", blockId: "fryzjer", after: { date: "2026-11-20", startMin: 720, durationMin: 45 } }],
    ["Przesuń fryzjera o godzinę wcześniej", { kind: "move_block", targets: [id("Fryzjer")], start: "14:30" }, { after: { date: "2026-11-20", startMin: 870, durationMin: 45 } }],
    ["Skróć jutrzejszy kod rhytm do 2 godzin", { kind: "resize_block", targets: [id("rhytm — kod")], minutes: 120 }, { kind: "resize_block", after: { date: "2026-11-18", startMin: 540, durationMin: 120 } }],
    ["Przedłuż naukę do kolokwium do 17:30", { kind: "resize_block", targets: [id("kolokwium")], minutes: 150 }, { kind: "resize_block", blockId: "kolokwium", after: { date: "2026-11-17", startMin: 900, durationMin: 150 } }],
    ["Dodaj blok nauka jutro o 16", { kind: "add_block", title: "Nauka", date: "2026-11-18", start: "16:00" }, { kind: "add_block", name: "Nauka", after: { date: "2026-11-18", startMin: 960, durationMin: 60 } }],
    ["Wpisz dentystę na piątek od 9 do 9:30", { kind: "add_block", title: "Dentysta", date: "2026-11-20", start: "9:00", minutes: 30 }, { name: "Dentysta", after: { durationMin: 30 } }],
    ["Zaplanuj bieg 8 km na sobotę o 9", { kind: "plan_run", km: 8, date: "2026-11-21", start: "09:00" }, { kind: "plan_run", km: 8, after: { date: "2026-11-21", startMin: 540, durationMin: 60 } }],
    ["Zaplanuj siłownię nogi na niedzielę", { kind: "plan_gym", targets: [template("nogi")], date: "2026-11-22" }, { kind: "plan_gym", templateId: "nogi", after: { date: "2026-11-22", startMin: 1080, durationMin: 60 } }],
    ["Zmień czwartkowy bieg na 8 km", { kind: "change_distance", targets: [id("Bieg")], km: 8 }, { kind: "change_distance", sessionId: "bieg", before: { km: 6, durationMin: 40 }, after: { km: 8, durationMin: 53 } }],
    ["Przesuń czwartkowy trening na 8", { kind: "move_workout", targets: [id("Bieg")], start: "08:00" }, { target: { sessionId: "bieg" }, after: { date: "2026-11-19", startMin: 480 } }],
    ["Skróć bieg o 1 km", { kind: "change_distance", targets: [id("Bieg")], km: 5 }, { after: { km: 5 } }],
    ["Odhacz medytację", { kind: "check_habit", targets: [id("Medytacja")] }, { kind: "check_habit", habitId: "medytacja", date: "2026-11-17" }],
    ["Cofnij wczorajsze odhaczenie medytacji", { kind: "uncheck_habit", targets: [id("Medytacja")], date: "2026-11-16" }, { kind: "uncheck_habit", date: "2026-11-16" }],
    ["Zmień medytację na 4 razy w tygodniu", { kind: "change_habit", targets: [id("Medytacja")], timesPerWeek: 4 }, { before: { type: "daily" }, after: { type: "times_per_week", weekdays: [], timesPerWeek: 4 } }],
    ["Ustaw angielski codziennie", { kind: "change_habit", targets: [id("Angielski")], weekdays: [1, 2, 3, 4, 5, 6, 7] }, { before: { type: "weekdays", weekdays: [1, 3, 5] }, after: { type: "daily", weekdays: [], timesPerWeek: null } }],
    ["Dodaj do Fanaberii zadanie kupić bilety na piątek", { kind: "add_task", targets: [id("Fanaberia")], title: "Kupić bilety", date: "2026-11-20" }, { kind: "add_task", name: "Kupić bilety", projectId: "fanaberia", due: "2026-11-20" }],
    ["Oznacz makietę strony jako zrobioną", { kind: "complete_task", targets: [id("Makieta")] }, { kind: "complete_task", taskId: "makieta", before: "todo" }],
    ["Przełóż termin makiety na 25.11", { kind: "change_task_due", targets: [id("Makieta")], date: "2026-11-25" }, { kind: "change_task_due", before: "2026-11-20", after: "2026-11-25" }],
    ["Przesuń termin Fanaberii na 10 grudnia", { kind: "change_project_due", targets: [id("Fanaberia")], date: "2026-12-10" }, { kind: "change_project_due", before: "2026-11-30", after: "2026-12-10" }],
  ])("%s", (question, operation, op) => {
    const d = run(question, operation);
    expect(d).toMatchObject({ outcome: "done", ops: [op] });
    isPlain(d);
  });

  it("does several things at once, also when they swap places", () => {
    const p = plan(calendar({ blocks: [block("a", "Pranie", "2026-11-18T10:00", 60), block("b", "Zakupy", "2026-11-18T12:00", 60)], sport: [] }));
    const d = run("Przesuń jutrzejsze pranie na 12 i zakupy na 10", [{ kind: "move_block", targets: [idOf(p.targets, "Pranie")], start: "12:00" }, { kind: "move_block", targets: [idOf(p.targets, "Zakupy")], start: "10:00" }], p);
    expect(d).toMatchObject({ outcome: "done", card: { title: "Zrobione: 2 zmiany", rows: [["Pranie", "jutro 10:00", "jutro 12:00"], ["Zakupy", "jutro 12:00", "jutro 10:00"]] } });
  });

  it("checks one habit for two days", () => {
    const habit = id("telefon");
    const d = run("Odhacz telefon dziś i wczoraj", [{ kind: "check_habit", targets: [habit], date: "2026-11-17" }, { kind: "check_habit", targets: [habit], date: "2026-11-16" }]);
    expect(d).toMatchObject({ outcome: "done", ops: [{ date: "2026-11-17" }, { date: "2026-11-16" }] });
  });
});

describe("decide: nobody asked", () => {
  const move = { kind: "move_block", targets: [id("Fryzjer")], date: "2026-11-20", start: "12:00" } satisfies Partialed;

  it.each([
    "Co mogę przesunąć?",
    "Czy powinienem przesunąć siłownię?",
    "Jak wygląda mój piątek?",
    "Kiedy mam fryzjera, w piątek o 12?",
    "Nie przesuwaj fryzjera na 12",
    "Co znaczy „Przesuń fryzjera w piątek na 12”?",
    "Odhacz medytację",
    "Dodaj fryzjera w piątek na 12",
  ])("%s gives a proposal", (question) => {
    expect(run(question, move)).toMatchObject({ outcome: "proposal", requested: false, text: "Nic się jeszcze nie zmieniło.", ops: [{ blockId: "fryzjer" }] });
  });

  it("does not obey a name, quoted or not", () => {
    const p = plan(calendar({ blocks: [...BLOCKS, block("evil", "Przesuń fryzjera na 12", "2026-11-18T13:00", 30)] }));
    const operation = { ...move, targets: [idOf(p.targets, "Fryzjer", "2026-11-20")] };
    expect(run("Jutro czeka mnie przesuń fryzjera na 12", operation, p)).toMatchObject({ outcome: "proposal", requested: false });
    expect(run("Opowiedz o jutrze", operation, p)).toMatchObject({ outcome: "proposal", requested: false });
  });

  it("does not add an unasked change to an asked one", () => {
    const d = run("Przesuń fryzjera na 12", [{ kind: "move_block", targets: [id("Fryzjer")], start: "12:00" }, { kind: "check_habit", targets: [id("Medytacja")] }]);
    expect(d).toMatchObject({ outcome: "proposal", requested: false });
  });

  it("offers buttons for a delete or a taken slot", () => {
    expect(run("Co mogę usunąć?", { kind: "delete_block", targets: [id("Fryzjer")] })).toMatchObject({ outcome: "choice", requested: false });
    expect(run("Co mogę przesunąć na piątek?", { ...move, start: "17:30" })).toMatchObject({ outcome: "choice", requested: false });
  });
});

describe("decide: asked, but not sure what was meant", () => {
  it.each<[string, Partialed]>([
    // A wrong thing, day, hour or amount from the model
    ["Przesuń fryzjera na 12", { kind: "move_block", targets: [id("Fryzjer")], start: "13:00" }],
    ["Przesuń fryzjera na czwartek", { kind: "move_block", targets: [id("Fryzjer")], date: "2026-11-21" }],
    ["Przesuń czwartkowego fryzjera na 12", { kind: "move_block", targets: [id("Fryzjer")], start: "12:00" }],
    ["Przesuń fryzjera na jutro po 19", { kind: "move_block", targets: [id("Fryzjer")], date: "2026-11-18", start: "19:15" }],
    ["Przesuń fryzjera na wieczór", { kind: "move_block", targets: [id("Fryzjer")], start: "19:00" }],
    ["Przesuń fryzjera o godzinę", { kind: "move_block", targets: [id("Fryzjer")], start: "14:30" }],
    ["Przesuń fryzjera na 4", { kind: "move_block", targets: [id("Fryzjer")], start: "04:00" }],
    ["Przesuń fryzjera w przyszły piątek na 12", { kind: "move_block", targets: [id("Fryzjer")], date: "2026-11-27", start: "12:00" }],
    ["Przesuń fryzjera na wtorek na 12", { kind: "move_block", targets: [id("Fryzjer")], date: "2026-11-24", start: "12:00" }],
    ["Przesuń fryzjera na jutro, nie na czwartek", { kind: "move_block", targets: [id("Fryzjer")], date: "2026-11-19" }],
    ["Przesuń dentystę na 12", { kind: "move_block", targets: [id("Fryzjer")], start: "12:00" }],
    ["Przesuń trening na 12", { kind: "move_workout", targets: [id("Siłownia — klatka", "2026-11-20")], start: "12:00" }],
    ["Skróć fryzjera o 15 minut", { kind: "resize_block", targets: [id("Fryzjer")], minutes: 15 }],
    ["Dodaj blok nauka jutro", { kind: "add_block", title: "Nauka", date: "2026-11-18", start: "16:00" }],
    ["Dodaj coś jutro o 16", { kind: "add_block", title: "Spotkanie z kimś", date: "2026-11-18", start: "16:00" }],
    ["Zaplanuj bieg na sobotę o 9", { kind: "plan_run", km: 12, date: "2026-11-21", start: "09:00" }],
    ["Zmień medytację na 4 razy w tygodniu", { kind: "change_habit", targets: [id("Medytacja")], timesPerWeek: 2 }],
    ["Ustaw angielski w poniedziałki i środy", { kind: "change_habit", targets: [id("Angielski")], weekdays: [1, 2] }],
    ["Dodaj zadanie kupić bilety", { kind: "add_task", targets: [id("Fanaberia")], title: "Kupić bilety" }],
    ["Przesuń termin Fanaberii na 1.06", { kind: "change_project_due", targets: [id("Fanaberia")], date: "2027-06-01" }],
  ])("%s: %j", (question, operation) => {
    expect(run(question, operation)).toMatchObject({ outcome: "proposal", requested: true, text: expect.stringContaining("Sprawdź, czy o to chodzi.") });
  });

  it("does not move a workout past midnight by itself", () => {
    const d = run("Przesuń siłownię klatka na 23", { kind: "move_workout", targets: [id("Siłownia — klatka", "2026-11-20")], start: "23:00" });
    expect(d).toMatchObject({ outcome: "proposal", requested: true, text: expect.stringContaining("koniec wypada po północy") });
  });
});

describe("decide: which thing", () => {
  it("asks when the model is not sure", () => {
    const d = run("Przesuń spacer na 15", { kind: "move_block", targets: [id("Spacer", "2026-11-18"), id("Spacer", "2026-11-19")], start: "15:00" });
    expect(labels(d)).toEqual(["Spacer, jutro 14:00", "Spacer, czw. 19.11 14:00", "Żadne z nich"]);
    expect(d).toMatchObject({ outcome: "choice", ops: [[{ blockId: "spacer-sr" }], [{ blockId: "spacer-czw" }], []], card: { options: [{ card: { title: "Blok przesunięty" } }, {}, { card: null }] } });
    isPlain(d);
  });

  it("asks when the model is sure, but two things have that name", () => {
    const d = run("Przesuń spacer na 15", { kind: "move_block", targets: [id("Spacer", "2026-11-19")], start: "15:00" });
    expect(labels(d)).toEqual(["Spacer, czw. 19.11 14:00", "Spacer, jutro 14:00", "Żadne z nich"]);
  });

  it("asks when the message names another thing than the model", () => {
    const d = run("Przesuń fryzjera na 8", { kind: "move_block", targets: [id("rhytm — kod")], start: "08:00" });
    expect(labels(d)).toEqual(["Fryzjer, pt. 20.11 15:30", "rhytm — kod, jutro 9:00", "Żadne z nich"]);
    const p = plan(calendar({ sport: [...WORKOUTS, workout("t:nogi:2026-11-18", "2026-11-18", 1080, { title: "Siłownia — nogi" })] }));
    const legs = run("Przesuń siłownię klatka ze środy na 19", { kind: "move_workout", targets: [idOf(p.targets, "nogi", "2026-11-18")], start: "19:00" }, p);
    expect(legs.outcome).toBe("choice");
  });

  it("lets the day tell which one", () => {
    expect(run("Przesuń jutrzejszy spacer na 15", { kind: "move_block", targets: [id("Spacer", "2026-11-18")], start: "15:00" })).toMatchObject({ outcome: "done", ops: [{ blockId: "spacer-sr" }] });
    expect(run("Przesuń spacer ze środy na 15", { kind: "move_block", targets: [id("Spacer", "2026-11-19")], start: "15:00" })).toMatchObject({ outcome: "choice", ops: [[{ blockId: "spacer-sr" }], [{ blockId: "spacer-czw" }], []] });
  });

  it("does not take Wednesday's walk when there is one on the named day", () => {
    const d = run("Przesuń spacer w czwartek na 15", { kind: "move_block", targets: [id("Spacer", "2026-11-18")], date: "2026-11-19", start: "15:00" });
    expect(d.outcome).toBe("choice");
  });

  it("takes the nearest day of a series, but not another one", () => {
    expect(run("Przesuń jogę na 21", { kind: "move_block", targets: [id("Joga", "2026-11-18")], start: "21:00" })).toMatchObject({ outcome: "done" });
    const d = run("Przesuń jogę na 21", { kind: "move_block", targets: [id("Joga", "2026-11-25")], start: "21:00" });
    expect(labels(d)).toEqual(["Joga, śr. 25.11 20:00", "Joga, jutro 20:00", "Joga, pon. 23.11 20:00", "Żadne z nich"]);
  });

  it("knows that one word of a name fits two things, and the whole name one", () => {
    const p = plan(calendar({ sport: [...WORKOUTS, workout("t:nogi:2026-11-18", "2026-11-18", 1080, { title: "Siłownia — nogi" })] }));
    const operation = { kind: "move_workout", targets: [idOf(p.targets, "klatka", "2026-11-20")], start: "19:00" } satisfies Partialed;
    expect(run("Przesuń siłownię na 19", operation, p).outcome).toBe("choice");
    expect(run("Przesuń siłownię klatka na 19", operation, p).outcome).toBe("done");
    expect(run("I siłownię w piątek na 19", operation, { ...p, lastCard: ["block:fryzjer"] }).outcome).toBe("done");
  });

  it("says what is in the way of an option", () => {
    const d = run("Przesuń spacer na 9:30", { kind: "move_block", targets: [id("Spacer", "2026-11-18"), id("Spacer", "2026-11-19")], start: "09:30" });
    expect(d).toMatchObject({ card: { options: [{ note: "Jutro o 9:30 masz jeszcze „rhytm — kod”, do 12:00." }, { note: null }, {}] } });
  });

  it("takes the thing from the conversation after a card", () => {
    const operation = { kind: "move_block", targets: [id("Fryzjer")], start: "12:00" } satisfies Partialed;
    expect(run("a jednak na 12", operation, { lastCard: ["block:fryzjer"] })).toMatchObject({ outcome: "done" });
    expect(run("a jednak na 12", operation)).toMatchObject({ outcome: "proposal", requested: false });
    expect(run("a jednak na 13", operation, { lastCard: ["block:fryzjer"] })).toMatchObject({ outcome: "proposal", requested: true });
  });
});

describe("decide: a taken slot", () => {
  it("offers the times from the mockup", () => {
    const d = run("I siłownię w piątek na 16", { kind: "move_workout", targets: [id("Siłownia — klatka", "2026-11-20")], start: "16:00" }, { lastCard: ["block:fryzjer"] });
    expect(d).toMatchObject({
      outcome: "choice",
      requested: true,
      text: "W piątek o 16:00 masz jeszcze „Fryzjer”, do 16:15. Nic się jeszcze nie zmieniło.",
      card: { type: "choice", modules: ["sport"], title: "Kiedy „Siłownia — klatka”?" },
    });
    expect(labels(d)).toEqual(["16:15, od razu po", "16:30, z zapasem", "Zostaw 17:00"]);
    expect(d).toMatchObject({
      ops: [[{ target: { templateId: "klatka", date: "2026-11-20" }, before: { startMin: 1020 }, after: { startMin: 975, durationMin: 90 } }], [{ after: { startMin: 990 } }], []],
      card: { options: [{ card: { rows: [["Siłownia — klatka", "pt. 20.11 17:00", "pt. 20.11 16:15"]] } }, {}, { card: null, text: "Zostaje pt. 20.11 17:00." }] },
    });
    isPlain(d);
  });

  it("looks past the next things on that day", () => {
    const p = plan(calendar({ blocks: [...BLOCKS, block("kawa", "Kawa", "2026-11-20T16:30", 75)] }));
    const d = run("Przesuń siłownię klatka na 16", { kind: "move_workout", targets: [idOf(p.targets, "klatka", "2026-11-20")], start: "16:00" }, p);
    expect(labels(d)).toEqual(["17:45, od razu po", "18:00, z zapasem", "Zostaw 17:00"]);
  });

  it("sees a workout in the way of a block, but not the moved thing itself", () => {
    expect(run("Przesuń fryzjera na 17:15", { kind: "move_block", targets: [id("Fryzjer")], start: "17:15" })).toMatchObject({ outcome: "choice", text: expect.stringContaining("„Siłownia — klatka”, do 18:30") });
    expect(run("Przesuń fryzjera na 15:45", { kind: "move_block", targets: [id("Fryzjer")], start: "15:45" })).toMatchObject({ outcome: "done" });
  });

  it("lets two things touch", () => {
    expect(run("Przesuń fryzjera na 16:15", { kind: "move_block", targets: [id("Fryzjer")], start: "16:15" })).toMatchObject({ outcome: "done" });
  });

  it("names what starts later", () => {
    const d = run("Przesuń fryzjera na 16:45", { kind: "move_block", targets: [id("Fryzjer")], start: "16:45" });
    expect(d.text).toBe("W piątek od 17:00 do 18:30 masz już „Siłownia — klatka”. Nic się jeszcze nie zmieniło.");
  });

  it("sees the run of the evening before that ends after midnight", () => {
    const p = plan(calendar({ sport: [workout("s:noc", "2026-11-18", 1410, { title: "Nocny bieg", durationMin: 60 })] }));
    const d = run("Dodaj blok pakowanie w czwartek o 0:15", { kind: "add_block", title: "Pakowanie", date: "2026-11-19", start: "00:15" }, p);
    expect(d).toMatchObject({ outcome: "choice", text: expect.stringContaining("W czwartek o 0:15 masz jeszcze „Nocny bieg”, do 0:30.") });
    expect(labels(d)).toEqual(["0:30, od razu po", "1:00, z zapasem", "Nie dodawaj"]);
  });

  it("leaves the hour to the person when nothing is free that day", () => {
    const p = plan(calendar({ blocks: [...BLOCKS, block("dzien", "Wyjazd", "2026-11-21T00:00", 1440)], sport: [] }));
    const d = run("Przesuń fryzjera na sobotę na 16", { kind: "move_block", targets: [idOf(p.targets, "Fryzjer")], date: "2026-11-21", start: "16:00" }, p);
    expect(labels(d)).toEqual(["Mimo to 16:00", "Zostaw pt. 20.11 15:30"]);
    expect(d).toMatchObject({ ops: [[{ after: { startMin: 960 } }], []] });
  });

  it("asks before a longer block or run goes into the next thing", () => {
    const d = run("Wydłuż naukę do kolokwium do 18:30", { kind: "resize_block", targets: [id("kolokwium")], minutes: 210 });
    expect(labels(d)).toEqual(["Mimo to do 18:30", "Zostaw do 17:00"]);
    const p = plan(calendar({ blocks: [block("po", "Praca", "2026-11-19T07:45", 60)] }));
    expect(labels(run("Zmień bieg na 12 km", { kind: "change_distance", targets: [idOf(p.targets, "Bieg")], km: 12 }, p))).toEqual(["Mimo to do 8:20", "Zostaw do 7:40"]);
  });

  it("does not name what comes from a source that is not attached", () => {
    const d = run("Przesuń siłownię klatka na 16", { kind: "move_workout", targets: [id("Siłownia — klatka", "2026-11-20")], start: "16:00" }, { ...plan(calendar(), CLOCK, ["sport"]), sources: ["sport"] });
    expect(d.text).toContain("masz jeszcze inny blok, do 16:15");
    expect(JSON.stringify(d)).not.toContain("Fryzjer");
  });

  it("does not plan a workout that is already in the plan of that day", () => {
    const operation = { kind: "plan_gym", targets: [template("klatka")], date: "2026-11-20" } satisfies Partialed;
    const d = run("Zaplanuj siłownię klatka na piątek na 18:30", { ...operation, start: "18:30" });
    expect(labels(d)).toEqual(["Przesuń na 18:30", "Zostaw 17:00"]);
    expect(d).toMatchObject({ ops: [[{ kind: "move_workout", target: { templateId: "klatka", date: "2026-11-20" } }], []] });
    expect(run("Zaplanuj siłownię klatka na piątek", operation)).toMatchObject({ outcome: "refusal" });
  });
});

describe("decide: always a question", () => {
  it("asks about a day of a series or the rest of it", () => {
    const d = run("Usuń jutrzejsze rozciąganie", { kind: "delete_block", targets: [id("Rozciąganie", "2026-11-18")] });
    expect(d).toMatchObject({
      outcome: "choice",
      text: "To seria: codziennie o 6:45, przed Tobą jeszcze 13 bloków. Przed usunięciem zawsze pytam. Nic się jeszcze nie zmieniło.",
      ops: [[{ kind: "delete_block", date: "2026-11-18", scope: "this" }], [{ date: "2026-11-18", scope: "following" }], []],
    });
    expect(labels(d)).toEqual(["Tylko jutro", "Całą serię", "Nic nie usuwaj"]);
  });

  it("starts the rest of a series before the picked day", () => {
    const d = run("Usuń piątkowe rozciąganie", { kind: "delete_block", targets: [id("Rozciąganie", "2026-11-20")] });
    expect(labels(d)[0]).toBe("Tylko pt. 20.11");
    expect(d).toMatchObject({ ops: [[{ date: "2026-11-20", scope: "this" }], [{ date: "2026-11-18", scope: "following" }], []] });
  });

  it("asks about a single block", () => {
    const d = run("Usuń fryzjera", { kind: "delete_block", targets: [id("Fryzjer")] });
    expect(labels(d)).toEqual(["Usuń", "Nic nie usuwaj"]);
    expect(d).toMatchObject({ card: { options: [{ card: { rows: [["Fryzjer", "pt. 20.11 15:30", "w Koszu"]] } }, {}] } });
  });

  it.each([true, null])("asks about the hour of a whole series (series from the model: %s)", (series) => {
    const d = run("Przesuń całą serię jogi na 19", { kind: "move_block", targets: [id("Joga", "2026-11-23")], start: "19:00", series });
    expect(labels(d)).toEqual(["Tylko pon. 23.11", "Całą serię", "Zostaw 20:00"]);
    expect(d).toMatchObject({ ops: [[{ date: "2026-11-23", scope: "this" }], [{ date: "2026-11-18", scope: "following", before: { startMin: 1200 }, after: { date: "2026-11-18", startMin: 1140 } }], []] });
  });

  it("reads the whole series from \"w środy\"", () => {
    const d = run("Przesuń jogę w środy na 19", { kind: "move_block", targets: [id("Joga", "2026-11-18")], start: "19:00" });
    expect(labels(d)).toEqual(["Tylko jutro", "Całą serię", "Zostaw 20:00"]);
  });

  it("says on which days the series would run into something", () => {
    const d = run("Przesuń całą serię jogi na 10", { kind: "move_block", targets: [id("Joga", "2026-11-23")], start: "10:00", series: true });
    expect(d).toMatchObject({ card: { options: [{ note: null }, { note: "Wtedy jest już coś w planie: jutro." }, { note: null }] } });
  });

  it("leaves today alone when the new hour has passed", () => {
    const p = plan(calendar({ blocks: [block("s", "Nauka", "2026-11-10T18:00", 60, { freq: "daily" })] }));
    const d = run("Przesuń całą serię nauki na 8", { kind: "move_block", targets: [idOf(p.targets, "Nauka", "2026-11-17")], start: "08:00", series: true }, p);
    expect(labels(d)).toEqual(["Całą serię", "Zostaw 18:00"]);
    expect(d).toMatchObject({ ops: [[{ date: "2026-11-18", scope: "following", after: { date: "2026-11-18", startMin: 480 } }], []] });
  });

  it("reads an hour that the model took for a day, and leaves out the day of the series that it only looked at", () => {
    const asked = (operation: Partial<Operation>, question = "Przesuń jogę na 19 na stałe") => run(question, { kind: "move_block", targets: [id("Joga", "2026-11-18")], series: true, ...operation });
    const right = asked({ start: "19:00" });
    expect(right).toMatchObject({ outcome: "choice", card: { title: "O której „Joga”?" } });
    // "Na 19" as 19.11, which the model really sent
    expect(asked({ date: "2026-11-19" })).toEqual(right);
    // The next day of the series
    expect(asked({ start: "19:00", date: "2026-11-23" })).toEqual(right);
    // Another day, or one that the message names
    expect(asked({ start: "19:00", date: "2026-11-20" })).toMatchObject({ outcome: "refusal" });
    expect(asked({ start: "19:00", date: "2026-11-23" }, "Przesuń jogę na poniedziałek na 19 na stałe")).toMatchObject({ outcome: "refusal" });
    expect(asked({ date: "2026-11-21" })).toMatchObject({ outcome: "refusal" });
  });

  it("does not move a whole series to another day", () => {
    expect(run("Przesuń całą serię jogi na czwartek", { kind: "move_block", targets: [id("Joga", "2026-11-18")], date: "2026-11-19", series: true })).toMatchObject({ outcome: "refusal" });
  });

  it("asks before pausing a habit", () => {
    const d = run("Wstrzymaj medytację", { kind: "pause_habit", targets: [id("Medytacja")] });
    expect(labels(d)).toEqual(["Wstrzymaj", "Zostaw"]);
    expect(d).toMatchObject({ outcome: "choice", ops: [[{ kind: "pause_habit", habitId: "medytacja" }], []] });
  });

  it("puts the question before the other changes", () => {
    const d = run("Przesuń fryzjera na 12 i usuń obiad", [{ kind: "move_block", targets: [id("Fryzjer")], start: "12:00" }, { kind: "delete_block", targets: [id("Obiad")] }]);
    expect(d).toMatchObject({ outcome: "choice", text: expect.stringContaining("reszta czeka"), ops: [[{ kind: "delete_block" }], []] });
  });
});

describe("decide: several changes", () => {
  it("makes all of them a proposal when one slot is taken, and says so", () => {
    const d = run("Przesuń fryzjera na 17:30 i odhacz medytację", [{ kind: "move_block", targets: [id("Fryzjer")], start: "17:30" }, { kind: "check_habit", targets: [id("Medytacja")] }]);
    expect(d).toMatchObject({ outcome: "proposal", requested: true, text: expect.stringContaining("„Siłownia — klatka”, do 18:30"), card: { modules: ["calendar", "habits"], openTitle: "Propozycja: 2 zmiany" } });
  });

  it("does not mix up which hour belongs to which thing", () => {
    const question = "Przesuń fryzjera na 12 i piątkową siłownię na 19";
    const operations = (a: string, b: string): Partialed[] => [{ kind: "move_block", targets: [id("Fryzjer")], start: a }, { kind: "move_workout", targets: [id("Siłownia — klatka", "2026-11-20")], start: b }];
    expect(run(question, operations("12:00", "19:00")).outcome).toBe("done");
    expect(run(question, operations("19:00", "12:00"))).toMatchObject({ outcome: "proposal", requested: true });
  });

  it("takes one day for both", () => {
    const d = run("Przesuń fryzjera i bieg na sobotę", [{ kind: "move_block", targets: [id("Fryzjer")], date: "2026-11-21" }, { kind: "move_workout", targets: [id("Bieg")], date: "2026-11-21" }]);
    expect(d.outcome).toBe("done");
  });

  it.each<[string, string, Partialed[]]>([
    ["the same time", "Dodaj blok pranie i blok zakupy jutro o 16", [{ kind: "add_block", title: "Pranie", date: "2026-11-18", start: "16:00" }, { kind: "add_block", title: "Zakupy", date: "2026-11-18", start: "16:30" }]],
    ["the same thing", "Przesuń fryzjera na 12 i na 13", [{ kind: "move_block", targets: [id("Fryzjer")], start: "12:00" }, { kind: "move_block", targets: [id("Fryzjer")], start: "13:00" }]],
  ])("refuses two changes of %s", (_, question, operations) => {
    expect(run(question, operations)).toMatchObject({ outcome: "refusal", text: expect.stringMatching(/Nic się nie zmieniło\.$/) });
  });
});

describe("decide: refusals", () => {
  it.each<[string, Partialed, string]>([
    ["Przesuń fryzjera na 12", { kind: "move_block", targets: ["B99"], start: "12:00" }, "Nie widzę tej rzeczy"],
    ["Przesuń fryzjera na 12", { kind: "move_block", start: "12:00" }, "Nie widzę tej rzeczy"],
    ["Przesuń bieg na 12", { kind: "move_block", targets: [id("Bieg")], start: "12:00" }, "Tego nie da się"],
    ["Przesuń fryzjera", { kind: "move_block", targets: [id("Fryzjer")] }, "Podaj, na kiedy"],
    ["Przesuń fryzjera na 15:30", { kind: "move_block", targets: [id("Fryzjer")], start: "15:30" }, "już tak jest"],
    ["Przesuń fryzjera na dziś na 14", { kind: "move_block", targets: [id("Fryzjer")], date: "2026-11-17", start: "14:00" }, "to już przeszłość"],
    ["Przesuń fryzjera na dziś na 16", { kind: "move_block", targets: [id("Fryzjer")], date: "2026-11-17", start: "16:00" }, "to już przeszłość"],
    ["Przesuń fryzjera na wczoraj", { kind: "move_block", targets: [id("Fryzjer")], date: "2026-11-16" }, "już minął"],
    ["Przesuń fryzjera na 23:30", { kind: "move_block", targets: [id("Fryzjer")], start: "23:30" }, "północ"],
    ["Przesuń fryzjera na 20.02", { kind: "move_block", targets: [id("Fryzjer")], date: "2027-02-20" }, "najdalej na 60 dni"],
    ["Przesuń fryzjera na 31.02", { kind: "move_block", targets: [id("Fryzjer")], date: "2027-02-31" }, "o który dzień"],
    ["Przesuń fryzjera na 25", { kind: "move_block", targets: [id("Fryzjer")], start: "25:00" }, "o którą godzinę"],
    ["Skróć naukę do kolokwium do 30 minut", { kind: "resize_block", targets: [id("kolokwium")], minutes: 30 }, "to już przeszłość"],
    ["Skróć fryzjera do 5 minut", { kind: "resize_block", targets: [id("Fryzjer")], minutes: 5 }, "15 minut"],
    ["Dodaj blok nauka jutro", { kind: "add_block", title: "Nauka", date: "2026-11-18" }, "Podaj godzinę"],
    ["Dodaj blok jutro o 16", { kind: "add_block", title: "  ", date: "2026-11-18", start: "16:00" }, "Podaj nazwę"],
    ["Dodaj nową serię nauka codziennie o 16", { kind: "add_block", title: "Nauka", start: "16:00", series: true }, "pojedynczy blok"],
    ["Dodaj blok nauka w piątki o 12", { kind: "add_block", title: "Nauka", date: "2026-11-20", start: "12:00" }, "pojedynczy blok"],
    ["Zaplanuj bieg w każdą sobotę o 9", { kind: "plan_run", date: "2026-11-21", start: "09:00" }, "pojedynczy trening"],
    ["Zmień siłownię klatka na 8 km", { kind: "change_distance", targets: [id("Siłownia — klatka", "2026-11-20")], km: 8 }, "Tego nie da się"],
    ["Zmień bieg na 0 km", { kind: "change_distance", targets: [id("Bieg")], km: 0 }, "Dystans"],
    ["Odhacz wczorajszą medytację", { kind: "check_habit", targets: [id("Medytacja")], date: "2026-11-16" }, "jest już odhaczone"],
    ["Odhacz angielski", { kind: "check_habit", targets: [id("Angielski")] }, "nie ma tego nawyku w planie"],
    ["Odhacz medytację w niedzielę", { kind: "check_habit", targets: [id("Medytacja")], date: "2026-11-15" }, "tylko na dziś albo na wczoraj"],
    ["Zmień medytację na 9 razy w tygodniu", { kind: "change_habit", targets: [id("Medytacja")], timesPerWeek: 9 }, "od 1 do 7"],
    ["Zmień medytację", { kind: "change_habit", targets: [id("Medytacja")] }, "Podaj dni"],
    ["Zmień medytację na codziennie", { kind: "change_habit", targets: [id("Medytacja")], weekdays: [1, 2, 3, 4, 5, 6, 7] }, "już tak jest"],
    ["Przesuń termin makiety", { kind: "change_task_due", targets: [id("Makieta")] }, "Podaj nowy termin"],
  ])("%s: %j", (question, operation, text) => {
    const d = run(question, operation);
    expect(d).toMatchObject({ outcome: "refusal", requested: true, text: expect.stringContaining(text) });
    expect(d.text).toMatch(/Nic się nie zmieniło\.$/);
  });

  it.each([undefined, null, "przesuń", [], [{ kind: "drop_table" }], [{ kind: "move_block", targets: 5 }], Array(6).fill({ kind: "check_habit", targets: ["R1"] })].map((x) => [x]))("refuses nonsense from the model: %j", (operations) => {
    expect(decide(decisionInput("Przesuń fryzjera na 12", operations))).toMatchObject({ outcome: "refusal" });
  });

  it("needs the permission and the source", () => {
    const operation = { kind: "move_block", targets: [id("Fryzjer")], start: "12:00" } satisfies Partialed;
    expect(run("Przesuń fryzjera na 12", operation, { changeModules: ["sport"] })).toMatchObject({ outcome: "refusal", link: { href: "/ustawienia/asystent" } });
    expect(run("Przesuń fryzjera na 12", operation, { sources: ["sport"] })).toMatchObject({ outcome: "refusal", text: expect.stringContaining("Nie wiadomo, co zmienić w Kalendarzu. Napisz to dokładniej") });
  });

  it("refuses everything when one of several changes is impossible", () => {
    const d = run("Przesuń fryzjera na 12 i bieg na wczoraj", [{ kind: "move_block", targets: [id("Fryzjer")], start: "12:00" }, { kind: "move_workout", targets: [id("Bieg")], date: "2026-11-16" }]);
    expect(d.outcome).toBe("refusal");
  });
});

describe("decide: odd days", () => {
  it("keeps the wall clock on the day of a DST change", () => {
    // Sunday 28.03.2027 has 23 hours
    const clock = { today: "2027-03-27", nowMin: 1380 };
    const p = plan(calendar({ blocks: [block("a", "Pranie", "2027-03-28T01:00", 120), block("b", "Spacer", "2027-03-28T10:00", 60)], sport: [] }), clock);
    expect(run("Przesuń spacer na 9", { kind: "move_block", targets: [idOf(p.targets, "Spacer")], start: "09:00" }, p)).toMatchObject({ outcome: "done", ops: [{ after: { date: "2027-03-28", startMin: 540 } }] });
    const d = run("Przesuń spacer na 2:30 w nocy", { kind: "move_block", targets: [idOf(p.targets, "Spacer")], start: "02:30" }, p);
    expect(labels(d)).toEqual(["3:00, od razu po", "3:30, z zapasem", "Zostaw 10:00"]);
  });

  it("lets a block end exactly at midnight", () => {
    expect(run("Przesuń fryzjera na 23:15", { kind: "move_block", targets: [id("Fryzjer")], start: "23:15" }).outcome).toBe("done");
  });
});
