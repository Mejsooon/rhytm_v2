// The card "Uzupełnij": rows that code found to be missing, and a value that only the person can choose. The operations
// without their values stay on the server; the browser sends the number of a row and its value.
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { isoDateSchema } from "@/features/calendar/schemas";
import { timeSchema } from "@/features/habits/schemas";
import { sleepMinutes } from "@/features/habits/sleep";
import { shortDay } from "@/features/sport/week-model";
import { hours } from "../context/facts";
import type { ChangeModule } from "../sources";
import type { ChangeCard } from "./decide";
import type { ResolvedOp } from "./operations";
import type { CardRow, Link } from "./planned-change";

export const MAX_FILL_ROWS = 10;

export type GapKind = "due" | "blocks" | "habits" | "nights";
// date: the day of the row, which the screen calls "dziś" or "wczoraj" as long as it is. min: the first day that a date may have. suggested: shown, never chosen for the person.
export type FillRow = { label: string; date?: IsoDate; detail: string; min?: IsoDate; suggested?: { value: IsoDate; label: string } };
// What fills a row in depends on gap only. total: with the rows that did not fit
export type FillCard = { type: "fill"; gap: GapKind; modules: ChangeModule[]; title: string; rows: FillRow[]; total: number };

type Without<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type FillTemplate =
  | Without<Extract<ResolvedOp, { kind: "change_task_due" | "change_project_due" | "confirm_block" | "log_sleep" }>, "after" | "status" | "sleptAt" | "wokeAt">
  | { kind: "check_habit"; name: string; habitId: string; date: IsoDate };
// By the index of the row
export type FillForm = { card: FillCard; ops: FillTemplate[]; link: Link };

export type BlockDecision = "done" | "partial" | "missed";
export type FillValue = IsoDate | BlockDecision | true | { sleptAt: string; wokeAt: string };
export type FilledRow = { row: number; value: FillValue };

export const DECISIONS: Record<BlockDecision, string> = { done: "zrobione", partial: "częściowo", missed: "niezrobione" };
export const lastDue = (today: IsoDate): IsoDate => `${Number(today.slice(0, 4)) + 2}${today.slice(4)}`;

// Never "jutro": the card can wait for days
export const dateText = (date: IsoDate, today: IsoDate) => `${shortDay(date)}${date.slice(0, 4) === today.slice(0, 4) ? "" : `.${date.slice(0, 4)}`}`;

const rowsSchema = z
  .array(z.object({ row: z.number().int().min(0), value: z.unknown() }))
  .min(1)
  .max(MAX_FILL_ROWS)
  .refine((rows) => new Set(rows.map((r) => r.row)).size === rows.length);
const decisionSchema = z.enum(["done", "partial", "missed"]);
const sleepSchema = z.object({ sleptAt: timeSchema, wokeAt: timeSchema }).refine((s) => s.sleptAt !== s.wokeAt);

// "07:00" → "7:00"
const clockText = (time: string) => time.replace(/^0/, "");
const CHOOSE = "Wybierz, co zapisać.";
export class BadValue extends Error {}

function fillIn(template: FillTemplate, { min }: FillRow, value: unknown, today: IsoDate): { op: ResolvedOp; row: CardRow } {
  const read = <T>(schema: z.ZodType<T>, message: string): T => {
    const { success, data } = schema.safeParse(value);
    if (!success) throw new BadValue(message);
    return data;
  };
  switch (template.kind) {
    case "change_task_due":
    case "change_project_due": {
      const after = read(isoDateSchema, CHOOSE);
      if (after < today || after > lastDue(today)) throw new BadValue("Termin może być od dziś do dwóch lat naprzód.");
      if (min && after < min) throw new BadValue(`„${template.name}”: termin nie może być przed startem projektu (${dateText(min, today)}).`);
      return { op: { ...template, after }, row: [template.name, template.before ? dateText(template.before, today) : "bez terminu", dateText(after, today)] };
    }
    case "confirm_block": {
      const status = read(decisionSchema, CHOOSE);
      return { op: { ...template, status }, row: [`${template.name} · ${dateText(template.at.date, today)}`, "", DECISIONS[status]] };
    }
    case "check_habit":
      read(z.literal(true), CHOOSE);
      return { op: template, row: [`${template.name} · ${dateText(template.date, today)}`, "", "odhaczone"] };
    case "log_sleep": {
      const times = read(sleepSchema, "Wpisz obie godziny, różne od siebie, np. 23:30 i 7:00.");
      return { op: { ...template, ...times }, row: [template.name, "", `${clockText(times.sleptAt)}–${clockText(times.wokeAt)} (${hours(sleepMinutes(times.sleptAt, times.wokeAt)!)})`] };
    }
  }
}

// values: straight from the browser. Throws BadValue with a sentence for the person.
export function readFill({ card, ops }: FillForm, values: unknown, today: IsoDate): { op: ResolvedOp; row: CardRow }[] {
  const parsed = rowsSchema.safeParse(values);
  if (!parsed.success || parsed.data.some(({ row }) => row >= ops.length)) throw new BadValue(CHOOSE);
  return parsed.data.sort((a, b) => a.row - b.row).map(({ row, value }) => fillIn(ops[row], card.rows[row], value, today));
}

const SAVED: Record<GapKind, string> = { due: "Terminy zapisane", blocks: "Bloki potwierdzone", habits: "Nawyki odhaczone", nights: "Sen zapisany" };

// The usual card of a change, which the filled one becomes
export const savedCard = ({ card, link }: FillForm, rows: CardRow[]): ChangeCard => ({ type: "change", modules: card.modules, title: SAVED[card.gap], openTitle: card.title, rows, link });
