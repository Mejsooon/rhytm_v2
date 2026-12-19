// What undo_block_changes has to put back so that only the change itself disappears. Pure. Each piece of a block (a
// field, a day, a task, a decision, a link) is compared in three states: before the change, right after it and now.
// What the change did not touch stays as it is now; what it touched returns, and a later edit of it is named first.
import { isDeepStrictEqual } from "node:util";

import type { IsoDate } from "@/components/controls/calendar-math";
import { expandOccurrences, startMinutes, type BlockRow, type ExceptionRow, type Recurrence } from "@/features/calendar/occurrences";
import { shortDay } from "@/features/sport/week-model";
import type { TaskRow } from "@/features/tasks/model";
import type { Database } from "@/types/database";
import { clean } from "../context/facts";
import type { Slot } from "./targets";

type Row<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];

// The result of block_snapshot; its arrays have no fixed order
export type Snapshot = {
  block: BlockRow;
  exceptions: ExceptionRow[];
  tasks: TaskRow[];
  statuses: Row<"block_statuses">[];
  habit_blocks: Row<"habit_blocks">[];
  course_link: Row<"learn_course_blocks"> | null;
  project_link: Row<"project_blocks"> | null;
};
// inTrash: the snapshot comes from the Trash, the block itself is gone
export type Now = { snapshot: Snapshot | null; inTrash: boolean };
// part: the second half of a series that the change split off. after: undefined = it was not saved, so nothing is known
// about later edits. projectDue: of the project whose fixed block it is
export type BlockStates = { before: Snapshot; after: Snapshot | null | undefined; now: Now; part: { after: Snapshot | null | undefined; now: Now } | null; projectDue?: IsoDate | null };

export type BlockUndo =
  // It must not be undone, also when the user insists: the result would be a double or wrong plan
  | { blocked: string }
  // edits: what the user changed later and undoing concerns; restore: null = it is already as before
  | { blocked: null; edits: string[]; restore: Snapshot | null };

export const same = isDeepStrictEqual;

// Where the occurrence with this original date is; null = it is not there. A one-off block has only its own day.
export function slotIn(s: Snapshot | null, date: IsoDate): Slot | null {
  if (!s) return null;
  const { block } = s;
  if (block.recurrence === null) return { date: block.start_local.slice(0, 10), startMin: startMinutes(block.start_local), durationMin: block.duration_min };
  const exceptions = s.exceptions.filter((e) => e.occurrence_date === date);
  const day = exceptions[0]?.new_start_local?.slice(0, 10) ?? date;
  const found = expandOccurrences([block], exceptions, day, day).find((o) => o.key === `${block.id}:${date}`);
  return found ? { date: found.date, startMin: found.startMin, durationMin: found.durationMin } : null;
}

const FIELDS = { title: "nazwa", start_local: "termin", duration_min: "długość", note: "notatka", category_id: "kategoria", remind: "przypomnienie", recurrence: "powtarzanie" } as const;
type Field = keyof typeof FIELDS;
const STATUS = { done: "oznaczenie jako zrobiony", partial: "oznaczenie jako częściowo zrobiony", missed: "oznaczenie jako niezrobiony" } as const;

const keyed = <T>(rows: T[], key: (row: T) => string) => new Map(rows.map((row) => [key(row), row]));
// Skips made by a trip come and go without the user; undo_block_changes works them out again
const own = (e: ExceptionRow) => e.trip_id === null;
const plain = (e: ExceptionRow | undefined) => e && [e.kind, e.new_start_local, e.new_duration_min, e.new_title];
const decision = (s: Row<"block_statuses"> | undefined) => s && [s.status, s.reason, s.decided_at, s.moves, s.moved_at];
const place = (t: TaskRow | undefined) => t && [t.occurrence_date, t.due_date];
const dayOf = (e: { occurrence_date: string }) => e.occurrence_date;
const taskId = (t: TaskRow) => t.id;
const linkKey = (h: Row<"habit_blocks">) => `${h.habit_id}|${h.valid_from}`;

export function undoBlock({ before, after: savedAfter, now: current, part, projectDue }: BlockStates): BlockUndo {
  const name = `„${clean(before.block.title)}”`;
  // A block that the change itself put in the Trash is simply gone
  const now = savedAfter === null && current.inTrash ? null : current.snapshot;
  const tail = part?.now.snapshot ?? null;
  // Without a saved state the present one is the base: everything that differs returns, and the caller has asked
  const after = savedAfter === undefined ? now : savedAfter;
  const tailAfter = part ? (part.after === undefined ? tail : part.after) : null;
  if (after && !now) return { blocked: `Bloku ${name} już nie ma.` };
  // Without its second half the series has to be whole already, as it is after an undo
  if (tailAfter && !tail && !same(now?.block.recurrence, before.block.recurrence)) return { blocked: `Nowej części serii ${name} już nie ma.` };
  // A later split or replacement leaves blocks we do not know, and the restored series would double them
  const isRest = (s: Snapshot) => !same(s.block.recurrence, before.block.recurrence);
  const isMoved = !after || isRest(after) || !same(after.block.start_local, before.block.start_local);
  // Without a saved state a shorter series may be the work of the change itself, but a one-off block never becomes one
  const isOther = now !== null && isRest(now) && (savedAfter === undefined ? before.block.recurrence === null : !same(now.block.recurrence, savedAfter?.block.recurrence));
  // The end of a fixed block follows the due date of its project, also a later one
  const isCurrentEnd = projectDue !== undefined && now !== null && ((now.block.recurrence as Recurrence | null)?.until ?? null) === projectDue;
  if ((tail && isRest(tail)) || (isMoved && isOther && !isCurrentEnd)) return { blocked: `Seria ${name} ma już inne powtarzanie, więc popraw ją w Kalendarzu.` };

  const edits = new Set<string>();
  // Something on the block itself has to be put back
  let changed = tail !== null;
  const id = before.block.id;
  const onBlock = <T extends { block_id: string }>(row: T): T => ({ ...row, block_id: id });
  if (current.inTrash && after) edits.add("blok w Koszu");
  if (part?.now.inTrash) edits.add("nowa część serii w Koszu");

  const block = { ...(now ?? before).block };
  for (const field of Object.keys(FIELDS) as Field[]) {
    const [b, a, c] = [before.block[field], after?.block[field], now?.block[field]];
    if (now && after && same(a, b)) continue;
    if (!same(c, b)) {
      changed = true;
      if (now && !same(c, a)) edits.add(FIELDS[field]);
    }
    Object.assign(block, { [field]: b });
  }
  if (tailAfter && tail) for (const field of Object.keys(FIELDS) as Field[]) if (!same(tailAfter.block[field], tail.block[field])) edits.add(FIELDS[field]);

  const all = <T>(pick: (s: Snapshot) => T[], ...parts: (Snapshot | null)[]) => parts.flatMap((s) => (s ? pick(s) : []));
  const days = <T extends { occurrence_date: string }>(pick: (s: Snapshot) => T[]) =>
    [keyed(pick(before), dayOf), keyed(all(pick, after, tailAfter), dayOf), keyed(all(pick, now, tail), dayOf)] as const;
  const every = (...maps: ReadonlyMap<string, unknown>[]) => [...new Set(maps.flatMap((m) => [...m.keys()]))].sort();
  const inTail = (row: { block_id: string } | undefined) => row !== undefined && row.block_id !== id;
  const short = (date: string) => shortDay(date).split(" ")[1];

  // A series that the change made longer ends earlier again
  const until = (block.recurrence as Recurrence | null)?.until;
  const isPastEnd = (row: { occurrence_date: string }) => until !== undefined && row.occurrence_date > until;

  const touched = new Set<string>();
  const exceptions: ExceptionRow[] = [];
  const tripSkips = all((s) => s.exceptions, now, tail).filter((e) => !own(e));
  const [eb, ea, ec] = days((s) => s.exceptions.filter(own));
  for (const date of every(eb, ea, ec)) {
    const [b, a, c] = [eb, ea, ec].map((m) => m.get(date));
    const isTouched = !same(plain(b), plain(a));
    const kept = isTouched ? b : c;
    if (kept) exceptions.push(onBlock(kept));
    if (isTouched) {
      // The user has split the series, so this day belongs to a block we do not know
      if (now && after && !isRest(after) && isRest(now) && expandOccurrences([now.block], [], date, date).length === 0) return { blocked: `Dnia ${short(date)} nie ma już w tej serii ${name}.` };
      touched.add(date);
      if (same(plain(c), plain(b))) continue;
      changed = true;
    }
    if (!same(plain(c), plain(a)) && (isTouched || inTail(c)) && (c || !tripSkips.some((e) => e.occurrence_date === date))) edits.add(`${c?.kind === "cancelled" ? "usunięty dzień" : "dzień"} ${short(date)}`);
  }
  // Those that went with a deleted part of the series come along too; undo_block_changes drops the outdated ones
  const lostSkips = before.exceptions.filter((e) => !own(e) && !tripSkips.some((x) => x.occurrence_date === e.occurrence_date));
  const skips = [...tripSkips, ...lostSkips].filter((e) => !exceptions.some((x) => x.occurrence_date === e.occurrence_date));

  const [tb, ta, tc] = [keyed(before.tasks, taskId), keyed(all((s) => s.tasks, after, tailAfter), taskId), keyed(all((s) => s.tasks, now, tail), taskId)];
  const tasks: TaskRow[] = [];
  for (const key of every(tb, tc)) {
    const [b, a, c] = [tb, ta, tc].map((m) => m.get(key));
    if (!c) {
      // Deleted by the change, not by the user
      if (b && !a) {
        tasks.push(b);
        changed = true;
      }
    } else if (b) {
      const isMoved = !same(place(a), place(b));
      tasks.push({ ...onBlock(c), ...(isMoved && { occurrence_date: b.occurrence_date, due_date: b.due_date }) });
      changed ||= inTail(c) || (isMoved && !same(place(c), place(b)));
    } else if (inTail(c)) {
      // Added to the second half, which disappears. One added to the block itself follows its day on its own.
      const moved = exceptions.find((e) => e.occurrence_date === c.occurrence_date)?.new_start_local;
      tasks.push({ ...onBlock(c), due_date: moved?.slice(0, 10) ?? c.occurrence_date });
      if (!a) edits.add(`zadanie „${clean(c.title)}”`);
    } else if (!a && isPastEnd(c)) edits.add(`zadanie „${clean(c.title)}”`);
  }

  const [sb, sa, sc] = days((s) => s.statuses);
  const statuses: Snapshot["statuses"] = [];
  const isMovedOff = block.recurrence === null && now !== null && now.block.start_local.slice(0, 10) !== block.start_local.slice(0, 10);
  for (const date of every(sb, sa, sc)) {
    const [b, a, c] = [sb, sa, sc].map((m) => m.get(date));
    const isTouched = !same(decision(b), decision(a));
    // The decision of a one-off block moves with it
    const isLater = c?.status != null && !same(decision(c), decision(a)) && !same(decision(c), decision(b));
    if (isLater && (isTouched || touched.has(date) || inTail(c) || isPastEnd(c) || (before.block.recurrence === null && changed))) edits.add(`${STATUS[c.status as keyof typeof STATUS]} ${short(date)}`);
    if (isLater && inTail(c)) statuses.push(onBlock(c));
    else if (isTouched && b) {
      statuses.push(b);
      // A later decision stays, see undo_block_changes
      changed ||= !same(decision(c), decision(b)) && !isLater;
      // restore_blocks moves the decision of a one-off block back to its day, if the row is not listed here
    } else if (!isTouched && c && !(isMovedOff && date === now?.block.start_local.slice(0, 10))) statuses.push(onBlock(c));
  }

  const [hb, ha, hc] = [keyed(before.habit_blocks, linkKey), keyed(all((s) => s.habit_blocks, after, tailAfter), linkKey), keyed(all((s) => s.habit_blocks, now, tail), linkKey)];
  const habitLinks: Snapshot["habit_blocks"] = [];
  for (const key of every(hb, ha, hc)) {
    const [b, a, c] = [hb, ha, hc].map((m) => m.get(key));
    const isTouched = a ? !b || a.valid_to !== b.valid_to || a.block_id !== b.block_id : b !== undefined;
    const isEdited = c ? !a || c.valid_to !== a.valid_to : a !== undefined;
    const isBack = c ? b !== undefined && c.valid_to === b.valid_to : b === undefined;
    // A link added to the second half would overlap the one that returns
    const kept = isTouched ? b : inTail(c) && before.habit_blocks.some((h) => h.habit_id === c?.habit_id) ? undefined : c;
    if (kept) habitLinks.push(onBlock(kept));
    if (isTouched && !isBack) changed = true;
    if (isEdited && ((isTouched && !isBack) || inTail(a) || inTail(c))) edits.add("powiązany nawyk");
  }

  const link = <K extends "course_link" | "project_link">(key: K, label: string): Snapshot[K] => {
    const value = (s: Snapshot | null | undefined) => s?.[key] && Object.entries(s[key]).filter(([k]) => k !== "block_id" && k !== "user_id").sort();
    if (tailAfter && tail && !same(value(tailAfter), value(tail))) edits.add(label);
    if (now && after && same(value(after), value(before))) return now[key];
    if (!same(value(now), value(before))) {
      changed = true;
      if (now && !same(value(now), value(after))) edits.add(label);
    }
    return before[key];
  };
  const course_link = link("course_link", "kurs");
  const project_link = link("project_link", "projekt");

  if (current.inTrash && after) changed = true;
  // Put back by the user in the meantime, for example from the Trash
  if (!changed) return { blocked: null, edits: [], restore: null };
  return { blocked: null, edits: [...edits], restore: { block, exceptions: [...exceptions, ...skips.map(onBlock)], tasks, statuses, habit_blocks: habitLinks, course_link, project_link } };
}

// A block made by the change that nobody has touched since
const content = (s: Snapshot) => [
  Object.keys(FIELDS).map((f) => s.block[f as Field]),
  s.exceptions.filter(own).map((e) => `${e.occurrence_date} ${plain(e)}`).sort(),
  s.tasks.map((t) => `${t.id} ${t.title} ${t.done}`).sort(),
  s.statuses.map((x) => `${x.occurrence_date} ${decision(x)}`).sort(),
  s.habit_blocks.map(linkKey).sort(),
  s.course_link?.course_id,
  s.project_link?.project_id,
];
export const isUntouched = (after: Snapshot, now: Snapshot) => same(content(after), content(now));
