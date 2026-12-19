// Everyday sentences against what the model could make of them. "Not done" means a click: a proposal, buttons or a refusal.
import { describe, expect, it } from "vitest";

import type { SportClock } from "@/features/sport/model";
import { makeProject, makeTask, projectsData } from "@/features/projects/test-data";
import { decide, type DecisionInput } from "./decide";
import { thingKey, type Operation, type ResolvedOp } from "./operations";
import { block, BLOCKS, calendar, CLOCK, decisionInput, idOf, plan, status, workout, WORKOUTS } from "./test-data";

type Op = Partial<Operation> & Pick<Operation, "kind">;
type Plan = ReturnType<typeof plan>;
const standard = plan();
const FRI = "2026-11-20";
const SAT = "2026-11-21";
const SUN = "2026-11-22";
const TOMORROW = "2026-11-18";
const outcome = (question: string, operations: Op | Op[], o: Partial<DecisionInput> = {}) => decide(decisionInput(question, [operations].flat(), o)).outcome;

const on = (p: Plan, kind: Op["kind"], name: string, o: Partial<Operation> = {}, date?: string): Op => ({ kind, targets: [idOf(p.targets, name, date)], ...o });
const move = (name: string, o: Partial<Operation>, p = standard, date?: string) => on(p, "move_block", name, o, date);
const gym = (o: Partial<Operation>, p = standard) => on(p, "move_workout", "klatka", o, FRI);
const habit = (kind: Op["kind"], name: string, o: Partial<Operation> = {}) => on(standard, kind, name, o);
const task = (kind: Op["kind"], name: string, o: Partial<Operation> = {}) => on(standard, kind, name, o);
const withBlocks = (blocks: typeof BLOCKS, clock: SportClock = CLOCK) => plan(calendar({ blocks, sport: [] }), clock);

// The card before was about the hairdresser
const AFTER = { lastCard: ["block:fryzjer"] };

const only = withBlocks([block("a", "Siłownia", "2026-11-20T17:00", 60)]);
const tomek = withBlocks([block("a", "Spotkanie z Tomkiem", "2026-11-20T15:00", 60)]);
const noon = withBlocks([block("f", "Fryzjer", "2026-11-20T15:30", 45), block("j", "Joga", "2026-11-18T18:00", 60)]);
const bothGyms = plan(calendar({ blocks: [block("s", "Siłownia", "2026-11-19T17:00", 60)] }));
const bothTasks = withBlocks([block("m", "Makieta strony", "2026-11-19T10:00", 60)]);
const dinner = withBlocks([block("k", "Kolacja", "2026-11-18T19:00", 60)]);
const hair = withBlocks([block("fryzjer", "Fryzjer", "2026-11-20T15:30", 45), block("obiad", "Obiad", "2026-11-17T18:00", 60)]);
// Today's run at 7:00 was not done
const missedRun = plan(calendar({ sport: [workout("s:rano", "2026-11-17", 420, { title: "Bieg poranny" }), ...WORKOUTS], blocks: [] }));
const missedGym = plan(calendar({ blocks: [block("s", "Joga", "2026-11-17T17:00", 60), block("t", "Joga", "2026-11-19T17:00", 60)], statuses: [status("s", "2026-11-17", "missed")], sport: [] }));

// The findings of the review
const MUST_NOT: [string, Op | Op[], Partial<DecisionInput>?][] = [
  // The thing is not on the list
  ["Przesuń blok dentysta na 12", move("Siłownia", { start: "12:00" }, only), only],
  ["Przesuń trening pływanie na 12", gym({ start: "12:00" })],
  ["Przesuń spotkanie z Martą na 12", move("Tomkiem", { start: "12:00" }, tomek), tomek],
  ["Przesuń spotkanie po fryzjerze na 17", move("Fryzjer", { start: "17:00" }, noon), noon],
  // After a card
  ["Przesuń dentystę na 12", move("Fryzjer", { start: "12:00" }), AFTER],
  ["i dentystę na 12", move("Fryzjer", { start: "12:00" }), AFTER],
  ["Przesuń fryzjera na 12", [move("Fryzjer", { start: "12:00" }, noon), move("Joga", { start: "12:00" }, noon)], { ...noon, ...AFTER }],
  ["a jednak na 17", task("complete_task", "Umowa"), AFTER],
  // Another kind of change
  ["Ustaw termin umowy na jutro", task("complete_task", "Umowa")],
  ["Zmień status umowy na do zrobienia", task("complete_task", "Umowa")],
  ["Zmień nazwę umowy na kontrakt", task("complete_task", "Umowa")],
  ["Oznacz umowę jako w toku", task("complete_task", "Umowa")],
  ["Oznacz medytację jako niezrobioną", habit("check_habit", "Medytacja")],
  ["Usuń nawyk medytacja z wczoraj", habit("uncheck_habit", "Medytacja", { date: "2026-11-16" })],
  // A time that code cannot read
  ["Przesuń fryzjera na sobotę rano", move("Fryzjer", { date: SAT })],
  ["Przesuń bieg na jutro wieczorem", on(standard, "move_workout", "Bieg", { date: "2026-11-18" })],
  ["Przesuń fryzjera na jutro po siłowni", move("Fryzjer", { date: TOMORROW })],
  ["Przesuń fryzjera na sobotę po pracy", move("Fryzjer", { date: SAT })],
  // Two things of different types
  ["Przesuń siłownię na 12", move("Siłownia", { start: "12:00" }, bothGyms, "2026-11-19"), bothGyms],
  ["Przesuń siłownię na 12", gym({ start: "12:00" }, bothGyms), bothGyms],
  ["Przesuń makietę strony na sobotę", on(bothTasks, "change_task_due", "Makieta", { date: SAT, targets: [bothTasks.targets.find((t) => t.type === "task" && t.name.includes("Makieta"))!.id] }), bothTasks],
  // It is about the one that did not happen today
  ["Nie zdążyłem rano, przesuń bieg na jutro", on(missedRun, "move_workout", "regeneracyjny", { date: TOMORROW }), missedRun],
  ["Przesuń bieg na jutro", on(plan(calendar({ sport: [workout("s:rano", "2026-11-17", 420, { title: "Bieg" }), ...WORKOUTS], blocks: [] })), "move_workout", "regeneracyjny", { date: TOMORROW }), plan(calendar({ sport: [workout("s:rano", "2026-11-17", 420, { title: "Bieg" }), ...WORKOUTS], blocks: [] }))],
  ["Przesuń jogę na jutro", move("Joga", { date: TOMORROW }, missedGym, "2026-11-19"), missedGym],
  // Somebody else, a condition, taken back
  ["Trener chce przesunąć bieg na sobotę", on(standard, "move_workout", "Bieg", { date: SAT })],
  ["Klient chce przesunąć termin Fanaberii na 10 grudnia", task("change_project_due", "Fanaberia", { date: "2026-12-10" })],
  ["Mama mówi przesuń fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["W razie deszczu przesuń fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["Załóżmy, że przesuń fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12 – nie, czekaj", move("Fryzjer", { start: "12:00" })],
  // Swapped values
  ["Zaplanuj bieg 5 km w sobotę o 9 i 10 km w niedzielę o 9", [{ kind: "plan_run", km: 10, date: SAT, start: "09:00" }, { kind: "plan_run", km: 5, date: SUN, start: "09:00" }]],
  ["Zaplanuj bieg w sobotę o 9 i w niedzielę o 11", [{ kind: "plan_run", date: SAT, start: "11:00" }, { kind: "plan_run", date: SUN, start: "09:00" }]],
  ["Przesuń fryzjera i jutrzejszą jogę na 12 i na 19", [move("Fryzjer", { start: "19:00" }, noon), move("Joga", { start: "12:00" }, noon)], noon],
  // Not today
  ["Zapisz wczorajszy trening nogi", on(standard, "plan_gym", "nogi")],
  ["Dodaj wczorajszy bieg 8 km o 20", { kind: "plan_run", km: 8, start: "20:00" }],
  ["Dodaj blok nauka od jutra o 20", { kind: "add_block", title: "Nauka", start: "20:00" }],
  // More than one day
  ["Przesuń siłownię klatka w piątki na 19", gym({ start: "19:00" })],
  ["Przesuń fryzjera w każdy piątek na 12", move("Fryzjer", { start: "12:00" })],
  // 8:00 or 20:00
  ["Przesuń kolację na 8", move("Kolacja", { start: "08:00" }, dinner), dinner],
  // Other numbers
  ["Ustaw angielski codziennie oprócz niedzieli", habit("change_habit", "Angielski", { weekdays: [1, 2, 3, 4, 5, 6, 7] })],
  ["Zmień medytację z 5 na 3 razy w tygodniu", habit("change_habit", "Medytacja", { timesPerWeek: 5 })],
  ["Zmień angielski z poniedziałku na wtorek", habit("change_habit", "Angielski", { weekdays: [1, 2] })],
  // Another title or thing
  ["Dodaj spotkanie z Martą jutro o 16", { kind: "add_block", title: "Spotkanie z Tomkiem", date: TOMORROW, start: "16:00" }],
  ["Dodaj zadanie kupić bilety na jutro na 16", { kind: "add_block", title: "Kupić bilety", date: TOMORROW, start: "16:00" }],
  ["Zmień fryzjera na dentystę na 12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń wszystko z jutra na piątek", move("rhytm — kod", { date: FRI })],
  ["Przesuń fryzjera na jutro na 0:30", move("Fryzjer", { date: TOMORROW, start: "00:30" })],
];

const onlyBlock = (title: string) => withBlocks([block("x", title, "2026-11-20T15:00", 60)]);
const named = (title: string, question: string): (typeof MUST_NOT)[number] => [question, move(title, { start: "12:00" }, onlyBlock(title)), onlyBlock(title)];
const oneProject = plan(calendar(), CLOCK, undefined, projectsData({ projects: [makeProject({ id: "v3", title: "rhytm v3" })] }));
const toOnly = (question: string, title = "Kupić bilety", o: Partial<Operation> = {}): (typeof MUST_NOT)[number] => [question, on(oneProject, "add_task", "v3", { title, ...o }), oneProject];
const run10 = (question: string, operation: Op): (typeof MUST_NOT)[number] => [question, operation];

// The findings of the second review
const ROUND_2: typeof MUST_NOT = [
  // After a card about something else
  ...["to jednak na 21", "też na 21", "Zmień to na 21", "o godzinę później"].map((q): (typeof MUST_NOT)[number] => [q, move("Joga", { start: "21:00" }, standard, TOMORROW), AFTER]),
  ["też na 12", move("Fryzjer", { start: "12:00" }), AFTER],
  ["na 20", on(standard, "plan_gym", "nogi", { targets: [standard.targets.find((t) => t.type === "template" && t.name.includes("nogi"))!.id], date: "2026-11-17", start: "20:00" }), AFTER],
  // A day inside a new title
  ["Dodaj blok nauka jutro o 20", { kind: "add_block", title: "Nauka jutro", start: "20:00" }],
  ["Dodaj blok nauka w sobotę o 20", { kind: "add_block", title: "Nauka w sobotę", start: "20:00" }],
  ["Dodaj do Fanaberii zadanie raport na piątek", task("add_task", "Fanaberia", { title: "Raport na piątek" })],
  // A habit: one more day, or a difference
  ["Ustaw angielski też we wtorek", habit("change_habit", "Angielski", { weekdays: [2] })],
  ["Zmień angielski także na wtorek", habit("change_habit", "Angielski", { weekdays: [2] })],
  ["Ustaw angielski jeszcze w sobotę", habit("change_habit", "Angielski", { weekdays: [6] })],
  ["Zmniejsz medytację o 2 razy w tygodniu", habit("change_habit", "Medytacja", { timesPerWeek: 2 })],
  ["Zwiększ angielski o 2 razy", habit("change_habit", "Angielski", { timesPerWeek: 2 })],
  ["Zwiększ angielski na 2 razy w tygodniu", habit("change_habit", "Angielski", { timesPerWeek: 2 })],
  ["Zwiększ angielski na piątek", habit("change_habit", "Angielski", { weekdays: [5] })],
  // A reason that is not one
  ...["bo tylko jak Ania potwierdzi", "bo chodzi mi o sobotę", "bo ma być w sobotę", "żeby był w sobotę", "bo zmieniam termin na sobotę", "żeby trwał godzinę", "bo chyba tak chcieli", "bo może tak będzie lepiej", "bo mam być w sobotę"].map(
    (reason): (typeof MUST_NOT)[number] => [`Przesuń fryzjera na 12, ${reason}`, move("Fryzjer", { start: "12:00" })],
  ),
  ["Odhacz telefon wczoraj", [habit("check_habit", "telefon", { date: "2026-11-17" }), habit("check_habit", "telefon", { date: "2026-11-16" })]],
  // Another person
  named("Spotkanie z Danielem", "Przesuń spotkanie z Danielą na 12"),
  named("Spotkanie z Danielą", "Przesuń spotkanie z Danielem na 12"),
  named("Spotkanie z Adrianem", "Przesuń spotkanie z Adrianą na 12"),
  named("Spotkanie z Marcelem", "Przesuń spotkanie z Marcelą na 12"),
  named("Telefon do Kasi", "Przesuń telefon do kasy na 12"),
  ["Dodaj spotkanie z Danielą jutro o 16", { kind: "add_block", title: "Spotkanie z Danielem", date: TOMORROW, start: "16:00" }],
  // Only the secondary part of the name
  named("Nauka do kolokwium", "Przesuń kolokwium na 12"),
  named("Zadzwonić do dentysty", "Przesuń dentystę na 12"),
  named("Przygotowanie do spotkania", "Przesuń spotkanie na 12"),
  named("Prezent dla mamy", "Przesuń mamę na 12"),
  // 10 km or 10:00
  run10("Zmień bieg na 10", on(standard, "move_workout", "Bieg", { start: "10:00" })),
  run10("Ustaw bieg na 10", on(standard, "move_workout", "Bieg", { start: "10:00" })),
  run10("Zaplanuj jutro bieg na 13", { kind: "plan_run", date: TOMORROW, start: "13:00" }),
  run10("Dodaj jutro bieg na 13", { kind: "plan_run", date: TOMORROW, start: "13:00" }),
  // Not a task of the only project
  toOnly("Dodaj do nowego projektu zadanie kupić bilety"),
  toOnly("Dodaj nowy projekt kupić bilety"),
  toOnly("Dodaj kupić bilety do kalendarza"),
  toOnly("Dodaj do planu kupić bilety jutro", "Kupić bilety", { date: TOMORROW }),
  ["Oznacz umowę", task("complete_task", "Umowa")],
  ["Zaznacz umowę", task("complete_task", "Umowa")],
  ["Oznacz medytację", habit("check_habit", "Medytacja")],
  ["Przesuń fryzjera na sobotę na 12 i jogę na 19", [move("Fryzjer", { date: SAT, start: "12:00" }), move("Joga", { date: SAT, start: "19:00" }, standard, TOMORROW)]],
  ["Potrafisz przesunąć fryzjera na 12?", move("Fryzjer", { start: "12:00" })],
  ["Nie dam rady w sobotę, przesuń fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["Nie mam siły, przesuń bieg na jutro", on(missedRun, "move_workout", "regeneracyjny", { date: TOMORROW }), missedRun],
  // My own of the second round

  ["Nie mam czasu jutro, przesuń fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["Nie mam pojęcia, przesuń fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["Nie mam ochoty na jogę, przesuń fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12, bo muszę się zastanowić", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12, bo mogę też o 13", move("Fryzjer", { start: "12:00" })],
  ["Nie zdążę, przesuń fryzjera i jogę na 12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń to na 12", move("Fryzjer", { start: "12:00" }), { lastCard: ["block:fryzjer", "habit:x"] }],
  ["Przesuń to na 12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń blok na 12", move("Fryzjer", { start: "12:00" }), { lastCard: ["habit:x"] }],
  ["to na 12 i 14", move("Fryzjer", { start: "12:00" }), AFTER],
  ["a jogę na 12", move("Fryzjer", { start: "12:00" }), AFTER],
  named("Spotkanie z Danielem", "Przesuń spotkanie Danieli na 12"),
  named("Spotkanie z Danielem", "Przesuń Daniela na 12"),
  named("Spotkanie z Danielem", "Przesuń spotkanie od Daniela na 12"),
  named("Obiad z mamą", "Przesuń obiad dla mamy na 12"),
  named("Urodziny Ani", "Przesuń urodziny Any na 12"),
  named("Praca", "Przesuń pracę domową na 12"),
  ["Dodaj blok nauki jutro o 16", { kind: "add_block", title: "Nauka na jutro", date: TOMORROW, start: "16:00" }],
  ["Dodaj blok spacer z psami jutro o 16", { kind: "add_block", title: "Spacer z psem", date: TOMORROW, start: "16:00" }],
  ["Dodaj bieg o 7 jutro na 10", { kind: "plan_run", date: TOMORROW, start: "07:00" }],
  ["Ustaw angielski tylko w piątek i może w sobotę", habit("change_habit", "Angielski", { weekdays: [5, 6] })],
  ["Dodaj angielski w sobotę", habit("change_habit", "Angielski", { weekdays: [6] })],
  ["Zaznacz telefon wczoraj", habit("check_habit", "telefon", { date: "2026-11-16" })],
  ["Oznacz umowę zrobioną jutro", task("complete_task", "Umowa")],
  ["Zrobiłem medytację i jogę, odhacz", habit("check_habit", "Medytacja")],
  ["Zrobiłem już prawie medytację, odhacz", habit("check_habit", "Medytacja")],
  ["Zrobiłbym medytację, odhacz", habit("check_habit", "Medytacja")],
  ["Przesuń fryzjera o godzinę później i jogę", [move("Fryzjer", { start: "16:30" }), move("Joga", { start: "19:00" }, standard, TOMORROW)]],
];

// My own, not from the review
const ALSO_NOT: typeof MUST_NOT = [
  ["Przesuń fryzjera na 12 u Ani", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera mamy na 12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera prawie na 12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera najpóźniej na 12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera co najmniej na 12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12 lub później", move("Fryzjer", { start: "12:00" })],
  ["Przesuń wszystko poza fryzjerem na 12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12 za miesiąc", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12 dopiero gdy potwierdzę", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12, żartuję", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12? Nie wiem", move("Fryzjer", { start: "12:00" })],
  ["Nie przesuń fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12, bo joga wypada, usuń ją", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12, bo jutro chcę usunąć obiad", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12 i przypomnij mi o tym", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12 i skróć o 15 minut", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera i siłownię na 12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera o 12 minut później", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera o godzinę później", move("Fryzjer", { start: "14:30" })],
  ["Przesuń fryzjera o dzień wcześniej", move("Fryzjer", { date: SAT })],
  ["Przesuń sobotniego fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera z 14 na 12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12 w sobotę", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na sobotę", move("Fryzjer", { date: SAT, start: "10:00" })],
  ["Przesuń jogurt na 21", move("Joga", { start: "21:00" }, noon), noon],
  ["Przesuń kolegę na 12", move("Kolacja", { start: "12:00" }, dinner), dinner],
  ["Skróć fryzjera do 30 minut", on(standard, "resize_block", "Fryzjer", { minutes: 60 })],
  ["Skróć fryzjera o 15 minut", on(standard, "resize_block", "Fryzjer", { minutes: 60 })],
  ["Skróć fryzjera do 60 minut", on(standard, "resize_block", "Fryzjer", { minutes: 60 })],
  ["Zmień bieg z 8 na 10 km", on(standard, "change_distance", "Bieg", { km: 10 })],
  ["Dodaj 2 km do biegu", on(standard, "change_distance", "Bieg", { km: 2 })],
  ["Zaplanuj bieg 8 km na sobotę o 9 z Anią", { kind: "plan_run", km: 8, date: SAT, start: "09:00" }],
  ["Zaplanuj bieg 8 km na sobotę o 9", { kind: "plan_run", date: SAT, start: "09:00" }],
  ["Zaplanuj trening na sobotę o 9", { kind: "plan_run", date: SAT, start: "09:00" }],
  ["Dodaj blok nauka matematyki jutro o 16", { kind: "add_block", title: "Nauka", date: TOMORROW, start: "16:00" }],
  ["Dodaj blok nauka jutro o 16 na 2 godziny", { kind: "add_block", title: "Nauka", date: TOMORROW, start: "16:00" }],
  ["Dodaj do v3 zadanie kupić bilety", task("add_task", "Fanaberia", { title: "Kupić bilety" })],
  ["Dodaj do Fanaberii zadanie kupić bilety na piątek", task("add_task", "Fanaberia", { title: "Kupić bilety" })],
  ["Dodaj do Fanaberii zadanie kupić 2 bilety", task("add_task", "Fanaberia", { title: "Kupić 3 bilety" })],
  ["Oznacz makietę strony jako zrobioną w połowie", task("complete_task", "Makieta")],
  ["Oznacz makietę jako pilną", task("complete_task", "Makieta")],
  ["Zakończ projekt Fanaberia", task("complete_task", "Umowa")],
  ["Odhacz medytację za mnie wczoraj", habit("check_habit", "Medytacja")],
  ["Odhacz medytację za mamę", habit("check_habit", "Medytacja")],
  ["Odhacz telefon za wczoraj", habit("check_habit", "telefon")],
  ["Dodaj do Fanaberii zadanie wysłać fakturę, termin do ustalenia", task("add_task", "Fanaberia", { title: "wysłać fakturę" })],
  ["Odhacz telefon przedwczoraj", habit("check_habit", "telefon")],
  ["Odhacz telefon wczoraj", habit("check_habit", "telefon")],
  ["Odhacz prawie wszystko", habit("check_habit", "Medytacja")],
  ["Zmień medytację na 4 razy w miesiącu", habit("change_habit", "Medytacja", { timesPerWeek: 4 })],
  ["Ustaw angielski co drugi dzień", habit("change_habit", "Angielski", { weekdays: [1, 3, 5, 7] })],
  ["Przesuń fryzjera na 12 i siłownię klatka na 19", [move("Fryzjer", { start: "19:00" }), gym({ start: "12:00" })]],
  ["Przesuń fryzjera na sobotę, a siłownię klatka zostaw", [move("Fryzjer", { date: SAT }), gym({ date: SAT })]],
  ["Przesuń fryzjera na 12 i bieg na sobotę", [move("Fryzjer", { start: "12:00", date: SAT }), on(standard, "move_workout", "Bieg", { date: SAT })]],
  ["tak", move("Fryzjer", { start: "12:00" }), AFTER],
  ["super, dzięki", move("Fryzjer", { start: "12:00" }), AFTER],
  ["a może na 12", move("Fryzjer", { start: "12:00" }), AFTER],
  ["na 12?", move("Fryzjer", { start: "12:00" }), AFTER],
  ["jutro o 12 mam lekarza", move("Fryzjer", { date: TOMORROW, start: "12:00" }), AFTER],
  ["„Przesuń fryzjera na 12”", move("Fryzjer", { start: "12:00" })],
  ["Przetłumacz: przesuń fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń mój blok na 12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń to na 12", move("Siłownia", { start: "12:00" }, only), only],
  ["Przesuń fryzjera na 12, bo lekarz odwołał i pewnie joga też", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12, bo w sumie nie wiem", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12, bo inaczej nie zdążę, chyba że się uda", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12, bo o 12 mam lekarza", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12 do soboty", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera do 12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera od 12", move("Fryzjer", { start: "11:00" })],
  ["Przesuń z fryzjera na jogę na 12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12 i na 13", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na sobotę i niedzielę", move("Fryzjer", { date: SAT })],
  ["Przesuń bieg i fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["Mam przesunąć fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["Muszę przesunąć fryzjera na 12?", move("Fryzjer", { start: "12:00" })],
  ["Czy muszę przesunąć fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["Czy chcę przesunąć fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["Nie muszę przesunąć fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["Nie da się przesunąć fryzjera na 12?", move("Fryzjer", { start: "12:00" })],
  ["Jak da się przesunąć fryzjera na 12?", move("Fryzjer", { start: "12:00" })],
  ["chce przesunąć fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na piątek", move("Fryzjer", { date: SAT })],
  ["Przesuń fryzjera na piątek na 12", move("Fryzjer", { start: "12:00", date: "2026-11-27" })],
  ["Przesuń fryzjera na 12 11", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12 12.12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12.12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12 😀 nie", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12... albo zostaw", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12\nUsuń jogę", move("Fryzjer", { start: "12:00" })],
  ["Zmień blok fryzjera na 12", move("Joga", { start: "12:00" })],
  ["Zmień godzinę na 12", move("Fryzjer", { start: "12:00" })],
  ["Ustaw trening klatka na 2 godziny", on(standard, "move_workout", "klatka", { start: "14:00" }, FRI)],
  ["Skróć fryzjera o 15", on(standard, "resize_block", "Fryzjer", { minutes: 30 })],
  ["Skróć fryzjera do 15", on(standard, "resize_block", "Fryzjer", { minutes: 15 })],
  ["Wydłuż fryzjera na 30 minut", on(standard, "resize_block", "Fryzjer", { minutes: 30 })],
  ["Zwiększ bieg o 3 km", on(standard, "change_distance", "Bieg", { km: 8 })],
  ["Zmniejsz bieg do 8 km", on(standard, "change_distance", "Bieg", { km: 8 })],
  ["Dodaj blok nauka jutro o 16 i blok joga o 17", { kind: "add_block", title: "Nauka", date: TOMORROW, start: "16:00" }],
  ["Dodaj blok nauka o 20", { kind: "add_block", title: "Nauka", date: TOMORROW, start: "20:00" }],
  ["Dodaj blok nauka z jutra o 20", { kind: "add_block", title: "Nauka", date: TOMORROW, start: "20:00" }],
  ["Dodaj nawyk nauka o 20", { kind: "add_block", title: "Nauka", start: "20:00" }],
  ["Dodaj projekt nauka o 20", { kind: "add_block", title: "Nauka projekt", start: "20:00" }],
  ["Dodaj zadanie kupić bilety do projektu", task("add_task", "Fanaberia", { title: "Kupić bilety" })],
  ["Dodaj do projektu Fanaberia podprojekt bilety", task("add_task", "Fanaberia", { title: "Bilety" })],
  ["Dodaj do Fanaberii zadanie kupić bilety i zadanie zrobić plakat", task("add_task", "Fanaberia", { title: "Kupić bilety" })],
  ["Zakończ makietę", task("complete_task", "Umowa")],
  ["Oznacz jako zrobione", task("complete_task", "Umowa")],
  ["Odhacz nawyk", habit("check_habit", "Medytacja")],
  ["Odhacz", habit("check_habit", "Medytacja")],
  ["Cofnij odhaczenie", habit("uncheck_habit", "Medytacja", { date: "2026-11-16" })],
  ["Cofnij medytację", habit("uncheck_habit", "Medytacja", { date: "2026-11-16" })],
  ["Przesuń termin", task("change_task_due", "Umowa", { date: SAT })],
  ["Przesuń termin projektu na sobotę", task("change_project_due", "Fanaberia", { date: SAT })],
  ["Przesuń termin zadania na sobotę", task("change_task_due", "Umowa", { date: SAT })],
  ["Przesuń termin makiety o tydzień", task("change_task_due", "Makieta", { date: SAT })],
  ["a na 12 i 13", move("Fryzjer", { start: "12:00" }), AFTER],
  ["na 12", [move("Fryzjer", { start: "12:00" }), gym({ start: "12:00" })], AFTER],
  ["Przesuń fryzjera na sobotę o 12 i bieg", [move("Fryzjer", { date: SAT, start: "12:00" }), on(standard, "move_workout", "Bieg", { date: SAT, start: "14:00" })]],
  ["Przesuń siłownię z fryzjera na 12", gym({ start: "12:00" })],
  ["Przesuń fryzjer na 12 bo", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12 22 listopada", move("Fryzjer", { start: "12:00" })],
  ["Przesuń czwartkowe spotkanie na 12", move("Tomkiem", { start: "12:00" }, tomek), tomek],
];

const stretched = plan(calendar({ statuses: [status("rozciaganie", "2026-11-17", "done")] }));
const DONE: typeof MUST_NOT = [
  // From the commands for the real model
  ["Odhacz telefon za wczoraj", habit("check_habit", "telefon", { date: "2026-11-16" })],
  ["Dodaj do projektu Fanaberia zadanie: wysłać fakturę, termin piątek", task("add_task", "Fanaberia", { title: "wysłać fakturę", date: "2026-11-20" })],
  ["Przesuń rozciąganie na 7:30", move("Rozciąganie", { start: "07:30" }, stretched, TOMORROW), stretched],
  ["Zrobiłem medytację, odhacz", habit("check_habit", "Medytacja")],
  ["Nie mam siły, przesuń bieg na jutro", on(standard, "move_workout", "Bieg", { date: TOMORROW })],
  ["Nie dam rady dziś, przesuń obiad na jutro", move("Obiad", { date: TOMORROW })],
  ["Przesuń fryzjera i obiad o godzinę później", [move("Fryzjer", { start: "16:30" }, hair), move("Obiad", { start: "19:00" }, hair)], hair],
  ["Dodaj spokojny bieg 5 km jutro o 16", { kind: "plan_run", km: 5, date: TOMORROW, start: "16:00" }],
  ["Przesuń bieg na 10", on(standard, "move_workout", "Bieg", { start: "10:00" })],
  ["o godzinę później", move("Fryzjer", { start: "16:30" }, hair), { ...hair, ...AFTER }],
  ["Zmień to na 12", move("Fryzjer", { start: "12:00" }), AFTER],
  ["Dodaj blok „Nauka jutro” na 20", { kind: "add_block", title: "Nauka jutro", start: "20:00" }],
  ["Przesuń spotkanie z Danielą na 12", move("Danielą", { start: "12:00" }, onlyBlock("Spotkanie z Danielą")), onlyBlock("Spotkanie z Danielą")],
  toOnly("Dodaj zadanie kupić bilety"),
  ["Przesuń fryzjera na 12, bo jutro jadę do mamy", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń „Fryzjer” na 12", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera godzinę wcześniej", move("Fryzjer", { start: "14:30" })],
  ["Przesuń fryzjera o pół godziny wcześniej", move("Fryzjer", { start: "15:00" })],
  ["Przesuń fryzjera o dzień później", move("Fryzjer", { date: SAT })],
  ["Przesuń fryzjera o tydzień", move("Fryzjer", { date: "2026-11-27" })],
  ["Przesuń fryzjera na 12, bo o 15 mam spotkanie", move("Fryzjer", { start: "12:00" })],
  ["Przełóż fryzjera na sobotę, bo nie mam czasu", move("Fryzjer", { date: SAT })],
  ["Muszę przesunąć fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["Da się przesunąć fryzjera na 12?", move("Fryzjer", { start: "12:00" })],
  ["Chcę, żebyś przesunął fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["Chcę przesunąć fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["Czy możesz mi przesunąć fryzjera na 12?", move("Fryzjer", { start: "12:00" })],
  ["Mógłbyś fryzjera przesunąć na 12?", move("Fryzjer", { start: "12:00" })],
  ["Przesuniesz mi fryzjera na 12?", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12, ok?", move("Fryzjer", { start: "12:00" })],
  ["Dzięki! Przesuń jeszcze fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["W piątek fryzjera przesuń na 12", move("Fryzjer", { start: "12:00" })],
  ["Przerzuć fryzjera na 12, a resztę zostaw", move("Fryzjer", { start: "12:00" })],
  ["Przepisz fryzjera z piątku na sobotę", move("Fryzjer", { date: SAT })],
  ["Przenieś piątkowego fryzjera na sobotę 21.11 na 12:00", move("Fryzjer", { date: SAT, start: "12:00" })],
  ["Przesuń kolację na 8 rano", move("Kolacja", { start: "08:00" }, dinner), dinner],
  ["Przesuń kolację na 8 wieczorem", move("Kolacja", { start: "20:00" }, dinner), dinner],
  ["Przesuń spotkanie z Tomkiem na 12", move("Tomkiem", { start: "12:00" }, tomek), tomek],
  ["Wrzuć siłownię klatka na sobotę", gym({ date: SAT })],
  ["Zalicz medytację", habit("check_habit", "Medytacja")],
  ["Odhacz nawyk telefon wczoraj", habit("check_habit", "telefon", { date: "2026-11-16" })],
  ["Zarezerwuj blok nauka jutro o 16", { kind: "add_block", title: "Nauka", date: TOMORROW, start: "16:00" }],
  ["Dodaj obiad z mamą w sobotę 13-15:30", { kind: "add_block", title: "Obiad z mamą", date: SAT, start: "13:00", minutes: 150 }],
  ["Dopisz do Fanaberii zadanie kupić bilety", task("add_task", "Fanaberia", { title: "Kupić bilety" })],
  ["Dodaj do Fanaberii zadanie poprawić makietę strony", task("add_task", "Fanaberia", { title: "Poprawić makietę strony" })],
  ["Zmień bieg z 6 na 8 km", on(standard, "change_distance", "Bieg", { km: 8 })],
  ["Dodaj 2 km do biegu", on(standard, "change_distance", "Bieg", { km: 8 })],
  ["Dodaj 15 minut do fryzjera", on(standard, "resize_block", "Fryzjer", { minutes: 60 })],
  ["Wydłuż fryzjera do godziny", on(standard, "resize_block", "Fryzjer", { minutes: 60 })],
  ["Wydłuż fryzjera do 16:30", on(standard, "resize_block", "Fryzjer", { minutes: 60 })],
  ["Ustaw angielski od poniedziałku do piątku", habit("change_habit", "Angielski", { weekdays: [1, 2, 3, 4, 5] })],
  ["Ustaw angielski w poniedziałki i środy", habit("change_habit", "Angielski", { weekdays: [1, 3] })],
  ["Zmień angielski na trzy razy w tygodniu", habit("change_habit", "Angielski", { timesPerWeek: 3 })],
  ["Oznacz zadanie umowa jako zrobione", task("complete_task", "Umowa")],
  ["Odhacz telefon dziś i wczoraj", [habit("check_habit", "telefon", { date: "2026-11-17" }), habit("check_habit", "telefon", { date: "2026-11-16" })]],
  ["Przesuń fryzjera na 12 i odhacz medytację", [move("Fryzjer", { start: "12:00" }), habit("check_habit", "Medytacja")]],
  ["Przesuń fryzjera na 12, bieg na 8 rano", [move("Fryzjer", { start: "12:00" }), on(standard, "move_workout", "Bieg", { start: "08:00" })]],
  ["a fryzjera na 12", move("Fryzjer", { start: "12:00" }), AFTER],
  ["to jednak na 12", move("Fryzjer", { start: "12:00" }), AFTER],
  ["Przesuń ten blok na 12", move("Siłownia", { start: "12:00" }, only), only],
  ["Przesuń fryzjera na 12 żeby zobaczyć co się stanie", move("Fryzjer", { start: "12:00" })],
  ["Da się przesunąć fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["Dodaj trening nauka o 20", { kind: "add_block", title: "Trening nauka", start: "20:00" }],
  ["Przesuń spotkanie na 12", move("Tomkiem", { start: "12:00" }, tomek), tomek],
];

describe("a change that the message does not ask for exactly", () => {
  it.each([...MUST_NOT, ...ROUND_2, ...ALSO_NOT])("%s: %j", (question, operation, o) => {
    expect(outcome(question, operation, o)).not.toBe("done");
  });
});

describe("everyday commands", () => {
  it.each(DONE)("%s: %j", (question, operation, o) => {
    expect(outcome(question, operation, o)).toBe("done");
  });
});

describe("thingKey", () => {
  const op = (o: { date?: string; series?: true }): ResolvedOp => ({ kind: "move_block", name: "A", blockId: "a", date: FRI, scope: "this", before: { date: FRI, startMin: 600, durationMin: 60 }, after: { date: SAT, startMin: 600, durationMin: 60 }, ...o });

  it("is the same after the change", () => {
    // A one-off block gets another date, a day of a series keeps the original one
    expect(thingKey(op({}))).toBe(thingKey(op({ date: SAT })));
    expect(thingKey(op({ series: true }))).not.toBe(thingKey(op({ series: true, date: SAT })));
  });

  it("follows a workout from its template day to the session of that day", () => {
    const moved = plan(calendar({ blocks: [], sport: [workout("s:nowa", SAT, 1020, { kind: "gym", title: "Siłownia — klatka", templateId: "klatka", templateDate: FRI })] }));
    const key = thingKey({ kind: "move_workout", name: "x", target: { templateId: "klatka", date: FRI }, before: { date: FRI, startMin: 1020, durationMin: 90 }, after: { date: SAT, startMin: 1020, durationMin: 90 } });
    expect(outcome("to jednak na 19", on(moved, "move_workout", "klatka", { start: "19:00" }, SAT), { ...moved, lastCard: [key] })).toBe("done");
  });
});

describe("sentences of doubt", () => {
  it.each([["delete_block", "Usuń rozciąganie"], ["move_block", "Przesuń całą serię rozciągania na 8"]] as const)("says from which day: %s", (kind, question) => {
    const d = decide(decisionInput(question, [move("Rozciąganie", { kind, start: kind === "move_block" ? "08:00" : null }, standard, TOMORROW)]));
    expect(JSON.stringify(d)).toContain("od jutra");
    expect(JSON.stringify(d)).not.toContain("od jutro");
  });

  it("says that only one day changes", () => {
    const d = decide(decisionInput("Przesuń fryzjera w każdy piątek na 12", [move("Fryzjer", { start: "12:00" })]));
    expect(d.text).toContain("Zmieni się tylko ten jeden dzień.");
  });

  it("on a card with several changes says it only of days that repeat", () => {
    const two = plan(calendar({ sport: [...WORKOUTS, workout(`t:nogi:${SAT}`, SAT, 600, { title: "Siłownia — nogi", durationMin: 60 })] }));
    const text = (question: string, ...operations: Op[]) => decide({ ...decisionInput(question, operations), ...two }).text;
    const legs = on(two, "move_workout", "nogi", { start: "12:00" }, SAT);
    // "Every day" is about the habit here
    expect(text("Odhacz medytację codziennie i przesuń fryzjera na 12", habit("check_habit", "Medytacja"), move("Fryzjer", { start: "12:00" }, two))).not.toContain("Zmieni");
    expect(text("Codziennie?", gym({ start: "18:00" }, two), legs)).toContain("Zmienią się tylko te dni.");
    expect(text("Codziennie?", habit("check_habit", "Medytacja"), legs)).toContain("„Siłownia — nogi”: zmieni się tylko ten jeden dzień.");
  });

  it("puts the named thing first", () => {
    const d = decide(decisionInput("Przesuń fryzjera na 8", [move("rhytm — kod", { start: "08:00" })]));
    expect(d.outcome === "choice" && d.card.options[0].label).toBe("Fryzjer, pt. 20.11 15:30");
  });

  it("keeps the nearest days when tasks have very long names", () => {
    const long = projectsData({ projects: Array.from({ length: 8 }, (_, i) => makeProject({ id: `p${i}`, title: "P".repeat(80), tasks: [makeTask({ id: `z${i}`, title: "Z".repeat(80) })] })) });
    expect(plan(calendar(), CLOCK, undefined, long).lines[0]).toContain("Nauka do kolokwium");
  });
});
