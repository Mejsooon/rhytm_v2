// Everyday sentences against what the model could make of them. "Not done" means a click: a proposal, buttons or a refusal.
import { describe, expect, it } from "vitest";

import type { SportClock } from "@/features/sport/model";
import { makeProject, makeTask, projectsData } from "@/features/projects/test-data";
import { decide, type DecisionInput } from "./decide";
import type { Operation } from "./operations";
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

const only = withBlocks([block("a", "Siłownia", "2026-11-20T17:00", 60)]);
const tomek = withBlocks([block("a", "Spotkanie z Tomkiem", "2026-11-20T15:00", 60)]);
const noon = withBlocks([block("f", "Fryzjer", "2026-11-20T15:30", 45), block("j", "Joga", "2026-11-18T18:00", 60)]);
const bothGyms = plan(calendar({ blocks: [block("s", "Siłownia", "2026-11-19T17:00", 60)] }));
const bothTasks = withBlocks([block("m", "Makieta strony", "2026-11-19T10:00", 60)]);
const dinner = withBlocks([block("k", "Kolacja", "2026-11-18T19:00", 60)]);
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
  ["Przesuń dentystę na 12", move("Fryzjer", { start: "12:00" }), { afterCard: true }],
  ["i dentystę na 12", move("Fryzjer", { start: "12:00" }), { afterCard: true }],
  ["Przesuń fryzjera na 12", [move("Fryzjer", { start: "12:00" }, noon), move("Joga", { start: "12:00" }, noon)], { ...noon, afterCard: true }],
  ["a jednak na 17", task("complete_task", "Umowa"), { afterCard: true }],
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
  ["Odhacz telefon przedwczoraj", habit("check_habit", "telefon")],
  ["Odhacz telefon wczoraj", habit("check_habit", "telefon")],
  ["Odhacz prawie wszystko", habit("check_habit", "Medytacja")],
  ["Zmień medytację na 4 razy w miesiącu", habit("change_habit", "Medytacja", { timesPerWeek: 4 })],
  ["Ustaw angielski co drugi dzień", habit("change_habit", "Angielski", { weekdays: [1, 3, 5, 7] })],
  ["Przesuń fryzjera na 12 i siłownię klatka na 19", [move("Fryzjer", { start: "19:00" }), gym({ start: "12:00" })]],
  ["Przesuń fryzjera na sobotę, a siłownię klatka zostaw", [move("Fryzjer", { date: SAT }), gym({ date: SAT })]],
  ["Przesuń fryzjera na 12 i bieg na sobotę", [move("Fryzjer", { start: "12:00", date: SAT }), on(standard, "move_workout", "Bieg", { date: SAT })]],
  ["tak", move("Fryzjer", { start: "12:00" }), { afterCard: true }],
  ["super, dzięki", move("Fryzjer", { start: "12:00" }), { afterCard: true }],
  ["a może na 12", move("Fryzjer", { start: "12:00" }), { afterCard: true }],
  ["na 12?", move("Fryzjer", { start: "12:00" }), { afterCard: true }],
  ["jutro o 12 mam lekarza", move("Fryzjer", { date: TOMORROW, start: "12:00" }), { afterCard: true }],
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
  ["a na 12 i 13", move("Fryzjer", { start: "12:00" }), { afterCard: true }],
  ["na 12", [move("Fryzjer", { start: "12:00" }), gym({ start: "12:00" })], { afterCard: true }],
  ["Przesuń fryzjera na sobotę o 12 i bieg", [move("Fryzjer", { date: SAT, start: "12:00" }), on(standard, "move_workout", "Bieg", { date: SAT, start: "14:00" })]],
  ["Przesuń siłownię z fryzjera na 12", gym({ start: "12:00" })],
  ["Przesuń fryzjer na 12 bo", move("Fryzjer", { start: "12:00" })],
  ["Przesuń fryzjera na 12 22 listopada", move("Fryzjer", { start: "12:00" })],
  ["Przesuń czwartkowe spotkanie na 12", move("Tomkiem", { start: "12:00" }, tomek), tomek],
];

const DONE: typeof MUST_NOT = [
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
  ["a fryzjera na 12", move("Fryzjer", { start: "12:00" }), { afterCard: true }],
  ["to jednak na 12", move("Fryzjer", { start: "12:00" }), { afterCard: true }],
  ["Przesuń ten blok na 12", move("Siłownia", { start: "12:00" }, only), only],
  ["Przesuń fryzjera na 12 żeby zobaczyć co się stanie", move("Fryzjer", { start: "12:00" })],
  ["Da się przesunąć fryzjera na 12", move("Fryzjer", { start: "12:00" })],
  ["Dodaj trening nauka o 20", { kind: "add_block", title: "Trening nauka", start: "20:00" }],
  ["Przesuń spotkanie na 12", move("Tomkiem", { start: "12:00" }, tomek), tomek],
];

describe("a change that the message does not ask for exactly", () => {
  it.each([...MUST_NOT, ...ALSO_NOT])("%s: %j", (question, operation, o) => {
    expect(outcome(question, operation, o)).not.toBe("done");
  });
});

describe("everyday commands", () => {
  it.each(DONE)("%s: %j", (question, operation, o) => {
    expect(outcome(question, operation, o)).toBe("done");
  });
});

describe("sentences of doubt", () => {
  it("says that only one day changes", () => {
    const d = decide(decisionInput("Przesuń fryzjera w każdy piątek na 12", [move("Fryzjer", { start: "12:00" })]));
    expect(d.text).toContain("Zmieni się tylko ten jeden dzień.");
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
