// What the agent asked to change, resolved into the operations that the app already carries out, shows on a card and
// undoes. Only facts are checked here: whether the thing exists, whether the time is ahead and free. What to do is up
// to the agent.
import { z } from "zod";

import type { ChangeCard } from "../changes/decide";
import { changedThing, type PlannedAction } from "../app-actions";
import { KIND_INFO, KINDS, moduleOf, thingKey, type Operation, type ResolvedOp } from "../changes/operations";
import { changeBlock, clashText, deleteBlock, overlap, planChange, Refusal, type Context, type PlannedChange } from "../changes/planned-change";
import type { Slot, TargetList } from "../changes/targets";
import type { ChangeModule } from "../sources";
import { planRecord, RECORD_KINDS, RECORD_MODULES, type PlannedRecord, type RecordData } from "./records";

// More at once, or a deletion, waits for a click
export const MAX_AT_ONCE = 5;

const changeSchema = z.object({
  kind: z.enum([...KINDS, ...RECORD_KINDS]),
  id: z.string().nullish().describe("Numer rzeczy z odczytu, np. B4. Przy dodawaniu nowej: projekt (add_task) albo szablon (plan_gym), poza tym pusty"),
  wholeSeries: z.boolean().nullish().describe("true: ten dzień serii i wszystkie późniejsze"),
  date: z.string().nullish().describe("Nowy dzień albo termin, RRRR-MM-DD"),
  start: z.string().nullish().describe("Nowa godzina początku, GG:MM"),
  minutes: z.number().nullish().describe("Nowa długość w minutach"),
  title: z.string().nullish().describe("Nazwa nowego bloku albo zadania"),
  km: z.number().nullish(),
  weekdays: z.array(z.number()).nullish().describe("1 = poniedziałek, 7 = niedziela"),
  timesPerWeek: z.number().nullish(),
  in: z.string().max(200).nullish().describe("Nazwa tego, do czego należy wpis: kategoria (add_expense), kurs (add_term), wyjazd (add_trip_point), książka (update_book)"),
  amount: z.number().nullish().describe("Kwota w złotych"),
  account: z.string().max(60).nullish().describe("Konto, tylko gdy ta osoba je podała"),
  author: z.string().max(120).nullish(),
  pages: z.number().int().min(1).max(4999).nullish().describe("Ile stron ma nowa książka"),
  page: z.number().int().min(0).max(4999).nullish().describe("Na której stronie jest czytanie"),
  status: z.enum(["now", "want", "drop"]).nullish().describe("Książka: now = czytana, want = do przeczytania, drop = odłożona"),
  evenIfBusy: z.boolean().nullish().describe("true tylko wtedy, gdy ta osoba wie, że ten czas jest zajęty, i tak chce"),
});
export const changesSchema = z.array(changeSchema).min(1).max(20);
export type Change = z.infer<typeof changeSchema>;

export type Planned = { ops: ResolvedOp[]; card: ChangeCard; needsClick: boolean };

const slotsOf = (ops: readonly ResolvedOp[]) => ops.flatMap((op) => ("after" in op && typeof op.after === "object" && "startMin" in op.after ? [op.after as Slot] : []));
// New and moved things of one request that would stand at the same time
const collide = (a: readonly ResolvedOp[], b: readonly ResolvedOp[]) => slotsOf(a).some((x) => slotsOf(b).some((y) => overlap(x, y)));

// Several calls in one answer are one card. null = they cannot be: the same thing twice, or two at the same time.
export function mergeChanges(a: Planned, b: Planned): Planned | null {
  const ops = [...a.ops, ...b.ops];
  const keys = ops.map((op) => (op.kind === "app" ? (changedThing(op) ?? "new:") : thingKey(op))).filter((key) => !key.startsWith("new:"));
  if (new Set(keys).size < keys.length || collide(a.ops, b.ops)) return null;
  return { ops, card: { ...a.card, modules: [...new Set([...a.card.modules, ...b.card.modules])], title: "Zmiany w planie", openTitle: "Wprowadzić zmiany?", rows: [...a.card.rows, ...b.card.rows] }, needsClick: a.needsClick || b.needsClick || ops.length > MAX_AT_ONCE };
}

// null = two of them change the same thing
export const joinActions = (list: PlannedAction[]): Planned | null => {
  const things = list.flatMap((x) => changedThing(x.op) ?? []);
  if (new Set(things).size < things.length) return null;
  const [{ card }] = list;
  const isOne = list.length === 1;
  return {
    ops: list.map((x) => x.op),
    card: { ...card, modules: [...new Set(list.flatMap((x) => x.card.modules))], title: isOne ? card.title : "Zmiany", openTitle: isOne ? card.openTitle : "Wprowadzić zmiany?", rows: list.flatMap((x) => x.card.rows) },
    needsClick: list.length > MAX_AT_ONCE || list.some((x) => x.needsClick),
  };
};

const isRecord = (change: Change) => (RECORD_KINDS as string[]).includes(change.kind);
// The modules of the entries among these changes
export const recordModules = (changes: Change[]) => [...new Set(changes.flatMap((c) => (isRecord(c) ? [RECORD_MODULES[c.kind as keyof typeof RECORD_MODULES]] : [])))];

const OFF = "Zmiany w tym module są wyłączone w Ustawieniach asystenta.";
function planOne(change: Change, list: TargetList, context: Context, records: RecordData | null): PlannedChange | PlannedRecord {
  if (!isRecord(change)) return planThing(change, list, context);
  const own = RECORD_MODULES[change.kind as keyof typeof RECORD_MODULES];
  if (!context.changeModules.includes(own) || !records?.[own]) throw new Refusal(OFF);
  return planRecord(change, records);
}

function planThing({ id, wholeSeries, evenIfBusy, kind, title, date, start, minutes, km, weekdays, timesPerWeek }: Change, list: TargetList, context: Context): PlannedChange {
  const rest = { kind: kind as Operation["kind"], title, date, start, minutes, km, weekdays, timesPerWeek };
  const operation: Operation = rest;
  const info = KIND_INFO[rest.kind];
  if (!context.changeModules.includes(info.module)) throw new Refusal(OFF);
  const target = info.target === null ? null : (list.targets.find((t) => t.id === id) ?? null);
  if (info.target !== null && target?.type !== info.target) throw new Refusal(`Nie ma takiej rzeczy o numerze ${id ?? "(brak)"} dla ${rest.kind}. Numery są w wyniku read.`);
  const isSeries = target?.type === "block" && wholeSeries === true && target.repeats !== null;
  const change = !isSeries ? planChange(operation, target, context) : rest.kind === "delete_block" ? deleteBlock(target, "following", context) : changeBlock(operation, target, "following", context);
  const clash = evenIfBusy ? null : clashText(change, context.clock.today);
  if (clash) throw new Refusal(`${clash} Powiedz o tym i zapytaj, co zrobić.`);
  return change;
}

// All of them or none. problems: for the agent, which can correct itself or ask.
export function planChanges(changes: Change[], list: TargetList, changeModules: readonly ChangeModule[], records: RecordData | null = null): Planned | { problems: string[] } {
  // The time that the other changes of this request make free
  const moved = new Set(changes.flatMap(({ kind, id }) => {
    const t = /^(?:move|delete)_/.test(kind) ? list.targets.find((x) => x.id === id) : undefined;
    return t?.type === "block" ? [`${t.blockId}:${t.origDate}`] : t?.type === "workout" ? [t.key] : [];
  }));
  const context: Context = { ...list, lastCard: [], sources: changeModules, changeModules, question: "", list: changes.filter((c): c is Change & Operation => !isRecord(c)), repeats: false, several: changes.length > 1, moved };
  const planned: (PlannedChange | PlannedRecord)[] = [];
  const problems: string[] = [];
  for (const change of changes) {
    try {
      planned.push(planOne(change, list, context, records));
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      problems.push(`${change.kind} ${change.id ?? change.title ?? ""}: ${error.text}`);
    }
  }
  const keys = planned.flatMap((p) => p.key ?? []);
  if (new Set(keys).size < keys.length) problems.push("Dwie zmiany tej samej rzeczy naraz. Połącz je w jedną.");
  if (planned.some((p, i) => !changes[i]?.evenIfBusy && collide([p.op], planned.slice(i + 1).map((x) => x.op)))) problems.push("Dwie rzeczy z tej prośby wypadają w tym samym czasie. Wybierz inne godziny albo zapytaj.");
  if (problems.length > 0) return { problems };
  const [first] = planned;
  const isOne = planned.length === 1;
  return {
    ops: planned.map((p) => p.op),
    card: {
      type: "change",
      modules: [...new Set(planned.map((p) => moduleOf(p.op)))],
      title: isOne ? first.title : "Zmiany w planie",
      openTitle: isOne ? first.openTitle : "Wprowadzić zmiany?",
      rows: planned.map((p) => p.row),
      link: first.link,
    },
    needsClick: planned.length > MAX_AT_ONCE || planned.some((p) => p.op.kind === "delete_block"),
  };
}
