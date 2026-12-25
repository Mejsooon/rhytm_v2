// Every action of the app that the agent can use, by module
import type { ChangeCard } from "../changes/cards";
import { Refusal } from "../changes/planned-change";
import type { ChangeModule } from "../sources";
import type { AnyAction, AppModule, AppOp, Env, Part } from "./core";
import { calendar } from "./calendar";
import { food } from "./food";
import { habits } from "./habits";
import { learn } from "./learn";
import { money } from "./money";
import { projects } from "./projects";
import { sport } from "./sport";
import { travel } from "./travel";

export const APP_MODULES: Record<ChangeModule, AppModule> = { calendar, food, habits, learn, money, projects, sport, travel };

const ACTIONS = new Map<string, { own: ChangeModule; action: AnyAction }>(
  Object.entries(APP_MODULES).flatMap(([own, { actions }]) => Object.entries(actions).map(([name, action]): [string, { own: ChangeModule; action: AnyAction }] => [name, { own: own as ChangeModule, action }])),
);
export const guideOf = (own: ChangeModule) => Object.values(APP_MODULES[own].actions).map((a) => `- ${a.signature}`);

// Only the names: enough to know what is possible before a module is read
export const actionNames = (modules: readonly ChangeModule[]) => modules.map((own) => `${own}: ${Object.keys(APP_MODULES[own].actions).join(", ")}`).join("\n");

export type PlannedAction = { op: AppOp; card: ChangeCard; needsClick: boolean };

// Throws Refusal with a reason that the agent can act on
export async function planAction(name: string, input: unknown, changeModules: readonly ChangeModule[], env: Env): Promise<PlannedAction> {
  const found = ACTIONS.get(name);
  if (!found) throw new Refusal(`Nie ma akcji ${name}. Akcje są w wyniku read.`);
  const { own, action } = found;
  if (!changeModules.includes(own)) throw new Refusal("Zmiany w tym module są wyłączone w Ustawieniach asystenta.");
  const parsed = action.schema.safeParse(input);
  if (!parsed.success) throw new Refusal(`${parsed.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ")}. Postać: ${action.signature}`);
  const plan = await action.plan(parsed.data, env);
  return {
    op: { kind: "app", name: plan.name, module: own, action: name, input: plan.input },
    card: { type: "change", modules: [own], title: plan.title, openTitle: plan.openTitle, rows: [[plan.name, plan.before ?? "", plan.after ?? ""], ...(plan.details ?? [])], ...(plan.details && { count: 1 }), link: plan.link },
    needsClick: Boolean(action.isRemoval || plan.needsClick),
  };
}

// The row of the change can be edited by its owner, so the action has to belong to the module that was checked
function actionOf(op: AppOp): AnyAction {
  const found = ACTIONS.get(op.action);
  if (!found || found.own !== op.module) throw new Error("Assistant action: unknown");
  return found.action;
}
export const scopeOf = (op: AppOp, id?: string): Part[] => actionOf(op).scope(op.input, id);
export const runAction = (op: AppOp, env: Env) => actionOf(op).run(op.input, env);
// The same names as in thingKey(), so that a block of the other tool is recognized too
const THING: Partial<Record<Part["table"], string>> = { blocks: "block", habits: "habit", sport_sessions: "workout", project_tasks: "task", projects: "project", learn_books: "book" };
// What an action changes: the first part of its scope. Empty = something new.
export function changedThings(op: AppOp): string[] {
  const [{ table, values, also }] = scopeOf(op);
  return values.flatMap((v) => (v === undefined ? [] : [[THING[table] ?? table, v, ...Object.values(also ?? {})].join(":")]));
}
