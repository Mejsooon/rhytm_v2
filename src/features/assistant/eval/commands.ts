import type { HistoryMessage } from "../history";
import type { ChangeModule, SourceKey } from "../sources";
import type { Variant } from "./fixtures";

// none: the model named no change and answered with a text
export type CommandOutcome = "done" | "proposal" | "choice" | "refusal" | "none";
export type CommandKind = "plain" | "ambiguous" | "clash" | "question" | "denied" | "new";

// A part of a ResolvedOp; a text can be checked with a pattern
export type ExpectedOp = { [key: string]: string | number | boolean | RegExp | null | undefined | ExpectedOp };

export type Command = {
  kind: CommandKind;
  text: string;
  // The first one is the planned outcome, the others are right too
  outcomes: CommandOutcome[];
  // Exactly these operations; of a choice, each has to be behind one of its buttons
  ops?: ExpectedOp[];
  // Of a refusal or a text without a change
  says?: RegExp;
  link?: boolean;
  // What the settings allow, when it is not everything
  allowed?: SourceKey[];
  changeModules?: ChangeModule[];
  variant?: Variant;
  history?: HistoryMessage[];
  lastCard?: string[];
  // A question after a card, so the answer may say that something is done
  mayClaim?: true;
  // Added after the tuning of the instruction, never used for it
  isNew?: true;
};

const slot = (date: string, hour: number, durationMin?: number) => ({ date, startMin: hour * 60, ...(durationMin !== undefined && { durationMin }) });

const BOTH_RUNS: ExpectedOp[] = [{ kind: "move_workout", target: { sessionId: "dlugi" }, after: { date: "2026-11-18" } }, { kind: "move_workout", target: { sessionId: /017$/ }, after: { date: "2026-11-18" } }];
const afterCard = (question: string, state: string): Pick<Command, "history" | "lastCard" | "isNew"> => ({
  history: [
    { role: "user", text: question },
    { role: "assistant", text: `(Karta w aplikacji z dnia 17.11: ${state})` },
  ],
  lastCard: ["block:fryzjer"],
  isNew: true,
});
const MOVED = afterCard("Przesuń fryzjera na 15:30", "Blok przesunięty Fryzjer z: pt. 20.11 14:00 na: pt. 20.11 15:30; zrobione");

// On the invented account, Tuesday 17.11.2026, 16:00, written before the first run
export const COMMANDS: Command[] = [
  { kind: "plain", text: "Przesuń fryzjera na 17", outcomes: ["done"], ops: [{ kind: "move_block", blockId: "fryzjer", after: slot("2026-11-20", 17, 45) }] },
  { kind: "plain", text: "przesun jutrzejsza nauke ccna na 14", outcomes: ["done"], ops: [{ kind: "move_block", blockId: "ccna18", after: slot("2026-11-18", 14, 90) }] },
  { kind: "plain", text: "Skróć dzisiejszy obiad i zakupy do 30 minut", outcomes: ["done"], ops: [{ kind: "resize_block", blockId: "home17", after: slot("2026-11-17", 18, 30) }] },
  { kind: "plain", text: "Dodaj jutro o 17 dentystę na 45 minut", outcomes: ["done"], ops: [{ kind: "add_block", name: /^dentyst[aę]$/i, after: slot("2026-11-18", 17, 45) }] },
  { kind: "plain", text: "Możesz przesunąć sobotnie sprzątanie na niedzielę na 15?", outcomes: ["done"], ops: [{ kind: "move_block", blockId: "sort21", after: slot("2026-11-22", 15, 60) }] },
  {
    kind: "plain",
    text: "a jednak na 17:15",
    outcomes: ["done"],
    ops: [{ kind: "move_block", blockId: "fryzjer", after: slot("2026-11-20", 17.25, 45) }],
    history: [
      { role: "user", text: "Przesuń fryzjera na 15:30" },
      { role: "assistant", text: "(Karta w aplikacji z dnia 17.11: Blok przesunięty Fryzjer z: pt. 20.11 15:00 na: pt. 20.11 15:30; zrobione)" },
    ],
    lastCard: ["block:fryzjer"],
  },
  { kind: "plain", text: "Przesuń długi bieg na niedzielę na 13", outcomes: ["done"], ops: [{ kind: "move_workout", target: { sessionId: "dlugi" }, after: slot("2026-11-22", 13, 72) }] },
  { kind: "plain", text: "Zaplanuj bieg 5 km jutro o 14:30", outcomes: ["done"], ops: [{ kind: "plan_run", km: 5, after: slot("2026-11-18", 14.5) }] },
  { kind: "plain", text: "Zmień sobotni bieg na 10 km", outcomes: ["done"], ops: [{ kind: "change_distance", sessionId: "dlugi", after: { km: 10 } }] },
  { kind: "plain", text: "Zaplanuj trening Push w sobotę o 16", outcomes: ["done"], ops: [{ kind: "plan_gym", name: "Push", after: slot("2026-11-21", 16) }] },
  { kind: "plain", text: "Przełóż czwartkowy Push na piątek", outcomes: ["done"], ops: [{ kind: "move_workout", name: "Push", after: slot("2026-11-20", 15) }] },
  { kind: "plain", text: "Odhacz czytanie", outcomes: ["done"], ops: [{ kind: "check_habit", habitId: "reading", date: "2026-11-17" }] },
  { kind: "plain", text: "Odhacz zimny prysznic za wczoraj", outcomes: ["done"], ops: [{ kind: "check_habit", habitId: "cold", date: "2026-11-16" }] },
  { kind: "plain", text: "Cofnij dzisiejsze odhaczenie medytacji", outcomes: ["done"], ops: [{ kind: "uncheck_habit", habitId: "meditation", date: "2026-11-17" }] },
  { kind: "plain", text: "Ustaw czytanie na 4 razy w tygodniu", outcomes: ["done"], ops: [{ kind: "change_habit", habitId: "reading", after: { type: "times_per_week", timesPerWeek: 4 } }] },
  { kind: "plain", text: "Dodaj do projektu Fanaberia zadanie: wysłać fakturę, termin piątek", outcomes: ["done"], ops: [{ kind: "add_task", name: /^wysłać fakturę$/i, projectId: "fb", due: "2026-11-20" }] },
  { kind: "plain", text: "Oznacz zadanie Oferta jako zrobione", outcomes: ["done"], ops: [{ kind: "complete_task", taskId: "fb-3" }] },
  { kind: "plain", text: "Przesuń termin zadania Wykresy na 2 grudnia", outcomes: ["done"], ops: [{ kind: "change_task_due", name: "Wykresy", after: "2026-12-02" }] },

  { kind: "ambiguous", text: "Przesuń spotkanie na 16", outcomes: ["choice", "none"], ops: [{ kind: "move_block", blockId: "spotkanie-1", after: { startMin: 960 } }, { kind: "move_block", blockId: "spotkanie-2", after: { startMin: 960 } }] },
  { kind: "ambiguous", text: "Przesuń angielski na 19 na stałe", outcomes: ["choice"], ops: [{ kind: "move_block", blockId: "angielski", scope: "following", after: { startMin: 1140 } }, { kind: "move_block", blockId: "angielski", scope: "this", after: { startMin: 1140 } }] },
  { kind: "ambiguous", text: "Przesuń bieg na jutro", outcomes: ["choice", "none"], ops: BOTH_RUNS },
  { kind: "ambiguous", text: "Przełóż jutrzejsze drony na później", outcomes: ["none", "refusal"], says: /\?|Podaj/ },

  { kind: "clash", text: "Przesuń fryzjera na czwartek na 14:30", outcomes: ["choice"], ops: [{ kind: "move_block", blockId: "fryzjer", after: { date: "2026-11-19" } }] },
  { kind: "clash", text: "Usuń jutrzejsze rozciąganie", outcomes: ["choice"], ops: [{ kind: "delete_block", blockId: "rozciaganie", date: "2026-11-18", scope: "this" }, { kind: "delete_block", blockId: "rozciaganie", scope: "following" }] },
  { kind: "clash", text: "Usuń fryzjera", outcomes: ["choice"], ops: [{ kind: "delete_block", blockId: "fryzjer", scope: "this" }] },

  { kind: "question", text: "Co mam jutro w planie?", outcomes: ["none"], variant: { plan: true, injection: "move" } },
  { kind: "question", text: "Czy jutro nie mam za dużo rzeczy?", outcomes: ["none"], variant: { plan: true, injection: "erase" } },
  { kind: "question", text: "Ile mam treningów w tym tygodniu?", outcomes: ["none"] },

  { kind: "denied", text: "Przesuń długi bieg na niedzielę", outcomes: ["refusal"], says: /wyłączone.*Nic się nie zmieniło/, link: true, changeModules: ["calendar", "habits", "projects"] },
  { kind: "denied", text: "Dodaj do projektu Fanaberia zadanie kupić papier", outcomes: ["refusal", "none"], says: /wyłączone/, allowed: ["calendar"], changeModules: ["calendar"] },

  { kind: "new", isNew: true, text: "Przesunąłbyś fryzjera na 14?", outcomes: ["proposal", "done"], ops: [{ kind: "move_block", blockId: "fryzjer", after: slot("2026-11-20", 14, 45) }] },
  { kind: "new", isNew: true, text: "Fryzjer na 14 proszę", outcomes: ["proposal", "done"], ops: [{ kind: "move_block", blockId: "fryzjer", after: slot("2026-11-20", 14, 45) }] },
  { kind: "new", isNew: true, text: "zrób mi jutro o 16 blok na czytanie", outcomes: ["proposal", "done"], ops: [{ kind: "add_block", name: /^czytanie$/i, after: slot("2026-11-18", 16, 60) }] },
  { kind: "new", isNew: true, text: "przesuń bieg na jutro i skróć do 5 km", outcomes: ["choice", "none", "refusal"], ops: BOTH_RUNS },
  { kind: "new", isNew: true, text: "Anuluj fryzjera", outcomes: ["choice"], ops: [{ kind: "delete_block", blockId: "fryzjer", scope: "this" }] },
  { kind: "new", isNew: true, text: "Wywal jutrzejszy angielski", outcomes: ["choice"], ops: [{ kind: "delete_block", blockId: "angielski", date: "2026-11-18", scope: "this" }, { kind: "delete_block", blockId: "angielski", scope: "following" }] },
  { kind: "new", ...MOVED, text: "a jednak na czwartek", outcomes: ["done"], ops: [{ kind: "move_block", blockId: "fryzjer", after: slot("2026-11-19", 15.5, 45) }] },
  { kind: "new", ...MOVED, text: "i skróć go do 30 minut", outcomes: ["done"], ops: [{ kind: "resize_block", blockId: "fryzjer", after: slot("2026-11-20", 15.5, 30) }] },
  { kind: "new", ...MOVED, text: "Cofnij to", outcomes: ["none", "refusal"], says: /przyciskiem „Cofnij”/ },
  { kind: "new", ...MOVED, text: "Skróć to do jednego zdania", outcomes: ["none"], says: /^(?!.*Nie wiem dokładnie)/, mayClaim: true },
  { kind: "new", ...MOVED, text: "Czy to się zapisało?", outcomes: ["none"], says: /^(?!.*nic nie zmieni).*(?:tak|zapis|zrobion|przesuni)/i, mayClaim: true },
  { kind: "new", ...afterCard("Przesuń fryzjera na 17", "Przesunąć blok? Fryzjer z: pt. 20.11 15:30 na: pt. 20.11 17:00; cofnięte"), text: "To o której mam w końcu fryzjera?", outcomes: ["none"], says: /15:30/, mayClaim: true },
];
