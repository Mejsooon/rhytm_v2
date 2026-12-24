// Changes that the phone may save later, shared by the server and mobile/. A change says what should be true ("done"),
// not "toggle", so sending it twice is harmless.
import type { MissReason } from "@/features/today/status-model";

// `amount`: progress towards a goal, or the minutes saved with the check
export type HabitState = { done: boolean; amount: number | null };
export type TaskState = { done: boolean };
export type BlockState = { status: "done" | "partial" | "missed" | null; reason: MissReason | null };

type Change<State> = {
  // Every state the phone knows about: the one the user saw, and those already sent without an answer
  seen: State[];
  target: State;
  // When the user decided
  at: string;
};

export type HabitChange = { kind: "habit"; habitId: string; date: string } & Change<HabitState>;
export type TaskChange = { kind: "task"; id: string } & Change<TaskState>;
// `date` is the original date of the occurrence
export type BlockChange = { kind: "block"; blockId: string; date: string } & Change<BlockState>;
export type PhoneChange = HabitChange | TaskChange | BlockChange;
export type ChangeState = PhoneChange["target"];

export type ChangeResult =
  | { outcome: "saved" }
  // Someone changed it elsewhere in the meantime: nothing is saved and the user chooses
  | { outcome: "conflict"; current: ChangeState }
  | { outcome: "gone" }
  // It will never be saved, `message` says why
  | { outcome: "refused"; message: string }
  // Worth sending again
  | { outcome: "failed" };

// Does `a` say everything that `b` says? A check without an amount and a status without a reason leave those open.
export function covers(a: ChangeState, b: ChangeState): boolean {
  if ("status" in a) return "status" in b && a.status === b.status && (b.reason === null || a.reason === b.reason);
  if ("status" in b || a.done !== b.done) return false;
  const [first, second] = [a, b].map((state) => ("amount" in state ? state.amount : null));
  return a.done ? second === null || first === second : (first ?? 0) === (second ?? 0);
}

export const isSameState = (a: ChangeState, b: ChangeState) => covers(a, b) && covers(b, a);
