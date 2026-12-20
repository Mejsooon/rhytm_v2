import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import type { Meal } from "@/features/food/model";
import type { SportTarget } from "@/features/sport/session-actions";
import type { ChangeModule } from "../sources";
import type { AppOp } from "../app-actions/core";
import type { MenuProduct } from "./menu";
import type { RecordKind, RecordOp } from "./records";
import type { Schedule, Slot, TargetType } from "./targets";

export const KINDS = [
  "move_block",
  "resize_block",
  "add_block",
  "delete_block",
  "move_workout",
  "plan_run",
  "plan_gym",
  "change_distance",
  "check_habit",
  "uncheck_habit",
  "change_habit",
  "pause_habit",
  "add_task",
  "complete_task",
  "change_task_due",
  "change_project_due",
] as const;
export type Kind = (typeof KINDS)[number];

// Only of the card "Uzupełnij" (fill.ts); never offered to the model
type FillKind = "confirm_block" | "log_sleep";
// Only of cards that code makes: the meal plan (menu.ts) and the calorie goal (agent/calorie-need.ts)
type FoodKind = "add_meals" | "set_food_goal";

export const MAX_OPERATIONS = 5;

// Flat, because a small model fills a flat list better. What a kind needs is checked by decide(), which can say it.
const operationSchema = z.object({
  kind: z.enum(KINDS).describe("Co zrobić"),
  targets: z.array(z.string()).max(3).nullish().describe("Numery rzeczy z listy, np. B4. Więcej niż jeden tylko wtedy, gdy nie wiadomo, o którą chodzi"),
  series: z.boolean().nullish().describe("true tylko wtedy, gdy chodzi o całą serię"),
  date: z.string().nullish().describe("Nowy dzień albo termin, RRRR-MM-DD"),
  start: z.string().nullish().describe("Nowa godzina początku, GG:MM"),
  minutes: z.number().nullish().describe("Długość po zmianie, w minutach"),
  title: z.string().nullish().describe("Nazwa nowego bloku albo zadania"),
  km: z.number().nullish().describe("Dystans po zmianie, w kilometrach"),
  weekdays: z.array(z.number()).nullish().describe("Dni nawyku, 1 = poniedziałek, 7 = niedziela. Codziennie = wszystkie"),
  timesPerWeek: z.number().nullish().describe("Ile razy w tygodniu"),
});
export const operationsSchema = z.array(operationSchema).min(1).max(MAX_OPERATIONS);
export type Operation = z.infer<typeof operationSchema>;

// target: null = the operation adds something and points to nothing
export const KIND_INFO: Record<Kind | FillKind | FoodKind | RecordKind, { module: ChangeModule; target: TargetType | null }> = {
  move_block: { module: "calendar", target: "block" },
  resize_block: { module: "calendar", target: "block" },
  add_block: { module: "calendar", target: null },
  delete_block: { module: "calendar", target: "block" },
  move_workout: { module: "sport", target: "workout" },
  plan_run: { module: "sport", target: null },
  plan_gym: { module: "sport", target: "template" },
  change_distance: { module: "sport", target: "workout" },
  check_habit: { module: "habits", target: "habit" },
  uncheck_habit: { module: "habits", target: "habit" },
  change_habit: { module: "habits", target: "habit" },
  pause_habit: { module: "habits", target: "habit" },
  add_task: { module: "projects", target: "project" },
  complete_task: { module: "projects", target: "task" },
  change_task_due: { module: "projects", target: "task" },
  change_project_due: { module: "projects", target: "project" },
  confirm_block: { module: "calendar", target: null },
  log_sleep: { module: "habits", target: null },
  add_meals: { module: "food", target: null },
  set_food_goal: { module: "food", target: null },
  add_transaction: { module: "money", target: null },
  add_book: { module: "learn", target: null },
  update_book: { module: "learn", target: null },
  add_term: { module: "learn", target: null },
  add_trip_point: { module: "travel", target: null },
};

// What execution carries out: exact ids, the state the card was based on (`before`) and the new values. Plain JSON for
// assistant_changes.ops; never sent to the browser or the model. `name` went through clean(), so compare it with
// clean(current name).
// `date` of a block is the ORIGINAL date of the occurrence. scope "following": this day of the series and all later
// ones; `before` and `after` are then the time of the series itself on that first day. series: the block repeats.
export type ResolvedOp =
  | { kind: "move_block" | "resize_block"; name: string; blockId: string; date: IsoDate; scope: "this" | "following"; series?: true; before: Slot; after: Slot }
  | { kind: "add_block"; name: string; after: Slot }
  | { kind: "delete_block"; name: string; blockId: string; date: IsoDate; scope: "this" | "following"; series?: true; before: Slot }
  | { kind: "move_workout"; name: string; target: SportTarget; before: Slot; after: Slot }
  | { kind: "plan_run"; name: string; after: Slot; km: number | null }
  | { kind: "plan_gym"; name: string; templateId: string; after: Slot }
  | { kind: "change_distance"; name: string; sessionId: string; before: Slot & { km: number | null }; after: Slot & { km: number } }
  | { kind: "check_habit" | "uncheck_habit"; name: string; habitId: string; date: IsoDate }
  | { kind: "change_habit"; name: string; habitId: string; before: Schedule; after: Schedule }
  | { kind: "pause_habit"; name: string; habitId: string; before: Schedule }
  | { kind: "add_task"; name: string; projectId: string; due: IsoDate | null }
  | { kind: "complete_task"; name: string; projectId: string; taskId: string; before: "todo" | "doing" }
  | { kind: "change_task_due"; name: string; projectId: string; taskId: string; before: IsoDate | null; after: IsoDate }
  | { kind: "change_project_due"; name: string; projectId: string; before: IsoDate | null; after: IsoDate }
  // at: where the occurrence was when the card was made; it has ended, so it is not a time to change
  | { kind: "confirm_block"; name: string; block: string; date: IsoDate; at: Slot; status: "done" | "partial" | "missed" }
  // date: the day of waking up
  | { kind: "log_sleep"; name: string; date: IsoDate; sleptAt: string; wokeAt: string }
  // products: not in the database yet; recipes: the new ones. Their ids and those of the meals are made together with the card.
  | { kind: "add_meals"; name: string; products?: MenuProduct[]; recipes: { id: string; name: string; meal: Meal; timeMin: number; items: [productId: string, grams: number][] }[]; entries: { id: string; date: IsoDate; meal: Meal; recipeId: string; qty: number }[] }
  // kcal without workouts, before the factor of the goal
  | { kind: "set_food_goal"; name: string; before: number; after: number }
  | RecordOp
  // Any action of the app (app-actions)
  | AppOp;

// Enough of an operation to know the permission that it needs
export type OpKind = { kind: Exclude<ResolvedOp["kind"], "app"> } | Pick<AppOp, "kind" | "module">;
export const moduleOf = (op: OpKind): ChangeModule => (op.kind === "app" ? op.module : KIND_INFO[op.kind].module);

// What an operation is about, the same before and after it: a moved one-off block gets another date, a day of a series
// and a workout from a template keep the day they were planned for. New things have no key to come back to.
export function thingKey(op: ResolvedOp): string {
  switch (op.kind) {
    case "move_block":
    case "resize_block":
    case "delete_block":
      return op.series ? `block:${op.blockId}:${op.date}` : `block:${op.blockId}`;
    case "move_workout":
      return "sessionId" in op.target ? `workout:${op.target.sessionId}` : `workout:${op.target.templateId}:${op.target.date}`;
    case "change_distance":
      return `workout:${op.sessionId}`;
    case "plan_gym":
      return `workout:${op.templateId}:${op.after.date}`;
    case "check_habit":
    case "uncheck_habit":
    case "change_habit":
    case "pause_habit":
      return `habit:${op.habitId}`;
    case "complete_task":
    case "change_task_due":
      return `task:${op.taskId}`;
    case "change_project_due":
      return `project:${op.projectId}`;
    case "update_book":
      return `book:${op.bookId}`;
    default:
      return `new:${op.name}`;
  }
}
