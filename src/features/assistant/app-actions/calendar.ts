// The calendar and Today for the agent: what `change` does not cover. That tool moves, shortens, adds and deletes
// blocks; here are the other fields, repeating, tasks in blocks, the status of a day and categories.
import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { changeOccurrence, createBlock } from "@/features/calendar/actions";
import { loadCalendar } from "@/features/calendar/load-calendar";
import { expandOccurrences, startMinutes, type BlockRow, type ExceptionRow, type Occurrence, type Recurrence } from "@/features/calendar/occurrences";
import { WEEKDAYS_SHORT } from "@/features/calendar/pl";
import { repeatsText } from "@/features/calendar/recurrence-text";
import { createBlockSchema, isoDateSchema, taskTitleSchema } from "@/features/calendar/schemas";
import { planScopeChange, type BlockPatch, type Scope } from "@/features/calendar/scope";
import { normalizeSeriesStart } from "@/features/calendar/series-start";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { createCategory, deleteCategory, moveCategory, setCategoryHidden, updateCategory } from "@/features/categories/actions";
import { CATEGORY_COLORS } from "@/features/categories/colors";
import { plain } from "@/features/food/library";
import { setBlockTasks } from "@/features/projects/block-tasks";
import { sportStatus } from "@/features/sport/model";
import { shortDay } from "@/features/sport/week-model";
import { addTask, deleteTask, renameTask, toggleTask } from "@/features/tasks/actions";
import type { TaskRow } from "@/features/tasks/model";
import { awayClock } from "@/features/today/away-clock";
import { moveOccurrence, setBlockStatus } from "@/features/today/status-actions";
import { MISS_REASONS, type MissReason } from "@/features/today/status-model";
import { categoryNamed, clashText, dayText, firstClash, Refusal, whenText, type Link } from "../changes/planned-change";
import type { Busy, Slot } from "../changes/targets";
import { clean, time } from "../context/facts";
import { action, byRef, hasRef, refOf, refSchema, type AppModule, type Env, type Part } from "./core";

const start = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Godzina ma postać GG:MM.");
const minutes = z.number().int().min(15).max(1440);
const blockTitle = z.string().trim().min(1).max(120);
const note = z.string().max(2000);
const repeat = z.union([z.enum(["none", "daily", "weekdays", "weekly"]), z.array(z.number().int().min(1).max(7)).min(1).max(7)]);
// "" = without an end
const until = z.union([z.literal(""), isoDateSchema]);
const DEFAULT_MINUTES = 60;

const minutesOf = (hour: string) => Number(hour.slice(0, 2)) * 60 + Number(hour.slice(3, 5));
const link = (date: string): Link => ({ href: `/kalendarz?widok=tydzien&data=${date}`, label: "Pokaż w Kalendarzu" });
const categoriesLink = { href: "/ustawienia/kalendarz", label: "Pokaż kategorie" };
const quoted = (text: string) => `„${clean(text)}”`;
const check = (error: { code: string } | null, what: string) => {
  if (error) throw new Error(`Assistant action: ${what} ${error.code}`);
};
const seriesOf = (block: Pick<BlockRow, "recurrence">) => block.recurrence as Recurrence | null;
const daysText = (days: number[]) => days.map((d) => WEEKDAYS_SHORT[d]).join(", ");
const repeatText = (r: Recurrence | null) =>
  r === null ? "jednorazowo" : `${r.freq === "custom" ? `co tydzień: ${daysText(r.byWeekday ?? [])}` : repeatsText(r)}${r.until ? ` do ${r.until}` : ""}`;

// Finding -------------------------------------------------------------------------------------------------------------

type Found = { block: BlockRow; exceptions: ExceptionRow[]; occurrence: Occurrence; date: IsoDate };

// The block with one of its occurrences. `date` of the result is the original one, under which everything is saved.
// isAnyDay: a change of the whole series needs no day.
async function findBlock(env: Env, ref: string, day: string | null | undefined, isAnyDay = false): Promise<Found> {
  const block = await byRef(env, "blocks", ref, "blok");
  const { data, error } = await env.supabase.from("block_exceptions").select("*").eq("block_id", block.id);
  check(error, "exceptions");
  const exceptions = data ?? [];
  const first = block.start_local.slice(0, 10);
  if (block.recurrence !== null && !day && !isAnyDay) throw new Refusal(`Blok ${quoted(block.title)} powtarza się, więc podaj date.`);
  const on = block.recurrence === null ? first : day;
  // An occurrence can be pointed at by its original day, which wins, or by the day to which it was moved
  const moves = exceptions.flatMap((e) => (e.new_start_local ? [{ date: e.occurrence_date, to: e.new_start_local.slice(0, 10) }] : []));
  const days = on ? [...new Set([on, ...moves.filter((m) => m.to === on || m.date === on).flatMap((m) => [m.date, m.to])])] : [];
  const all = on ? days.flatMap((d) => expandOccurrences([block], exceptions, d, d)) : expandOccurrences([block], exceptions, first, addDays(first, 366));
  const occurrence = on ? (all.find((o) => o.key === `${block.id}:${on}`) ?? all.find((o) => o.date === on)) : all[0];
  if (!occurrence) throw new Refusal(`Bloku ${quoted(block.title)} nie ma ${on ? `w dniu ${on}` : "w kalendarzu"}. Dni są w wyniku read.`);
  return { block, exceptions, occurrence, date: occurrence.key.slice(-10) };
}

// The categories that this answer adds: they are not in the database yet
const newCategories = (env: Env) =>
  (env.plannedOps ?? []).flatMap((op) => {
    if (op.kind !== "app" || op.action !== "save_block_category") return [];
    const { newId, name, color } = op.input as { newId?: string; name?: string; color?: string };
    return newId ? [{ id: newId, name: name!, color: color! }] : [];
  });

// By name or reference; "" = without a category
async function categoryOf(env: Env, name: string): Promise<{ id: string; name: string } | null> {
  if (name.trim() === "") return null;
  const { data, error } = await env.supabase.from("categories").select("*").eq("user_id", env.userId).order("position", { ascending: true });
  check(error, "categories");
  const own = [...(data ?? []).filter((c) => !c.is_system), ...newCategories(env)];
  return own.find((c) => name.startsWith("#") && hasRef(c.id, name)) ?? categoryNamed(name, own);
}

async function projectOf(env: Env, name: string): Promise<{ id: string; title: string } | null> {
  if (name.trim() === "") return null;
  const { data, error } = await env.supabase.from("projects").select("id, title").eq("user_id", env.userId).is("deleted_at", null).in("status", ["wip", "plan"]);
  check(error, "projects");
  const found = (data ?? []).filter((p) => plain(p.title) === plain(name) || (name.startsWith("#") && hasRef(p.id, name)));
  if (found.length !== 1) throw new Refusal(`${found.length > 1 ? "Jest więcej niż jeden projekt" : "Nie ma projektu w toku ani w planie"} o nazwie ${quoted(name)}.`);
  return found[0];
}

// A project task that returns to a block links the block to the project (a database trigger), so a block that has such
// tasks and no project would not come back as it was
async function refuseUnlinked(env: Env, tasks: Pick<TaskRow, "block_id" | "project_task_id">[]): Promise<void> {
  const blocks = [...new Set(tasks.filter((t) => t.project_task_id !== null).map((t) => t.block_id))];
  if (blocks.length === 0) return;
  const { data, error } = await env.supabase.from("project_blocks").select("block_id").in("block_id", blocks);
  check(error, "project links");
  if ((data ?? []).length < blocks.length) throw new Refusal("W tym bloku są zadania projektu, do którego blok nie należy, więc tej zmiany nie dałoby się cofnąć. Trzeba ją zrobić ręcznie w Kalendarzu.");
}

async function tasksIn(env: Env, blockId: string, date?: IsoDate): Promise<TaskRow[]> {
  const query = env.supabase.from("tasks").select("*").eq("block_id", blockId).eq("user_id", env.userId);
  const { data, error } = await (date ? query.eq("occurrence_date", date) : query);
  check(error, "tasks");
  return data ?? [];
}

async function findTasks(env: Env, refs: string[]): Promise<TaskRow[]> {
  if (new Set(refs.map((ref) => ref.replace("#", ""))).size < refs.length) throw new Refusal("To samo zadanie jest podane dwa razy.");
  return Promise.all(refs.map((ref) => byRef(env, "tasks", ref, "zadanie")));
}

// shortcut: of a series only its nearest day is checked; check more days when later clashes turn out to matter
async function refuseClash(env: Env, slot: Slot, ownKey?: string): Promise<void> {
  const { today } = env.clock;
  const range = { from: addDays(slot.date, -1), to: addDays(slot.date, 1) };
  const data = await loadCalendar(env.supabase, env.userId, range, undefined, today, { allWorkouts: true });
  const busy: Busy[] = [
    ...expandOccurrences(data.blocks, data.exceptions, range.from, range.to)
      .filter((o) => o.key !== ownKey)
      .map((o) => ({ key: o.key, date: o.date, startMin: o.startMin, durationMin: o.durationMin, name: clean(o.title), source: "calendar" as const })),
    // The names of workouts belong to the Sport module, which may be off
    ...data.sport.filter((i) => sportStatus(i, env.clock) !== "missed").map((i) => ({ key: i.key, date: i.date, startMin: i.startMin, durationMin: i.durationMin, name: null, source: "sport" as const })),
  ];
  const clash = clashText({ slot, clash: firstClash(slot, busy, new Set()) }, today);
  if (clash) throw new Refusal(`${clash} Powiedz o tym i zapytaj, co zrobić. Gdy ta osoba i tak tak chce, podaj evenIfBusy: true.`);
}

function seriesFrom(pattern: z.infer<typeof repeat> | null | undefined, end: string | null | undefined, current: Recurrence | null): Recurrence | null {
  const base: Recurrence | null = pattern == null ? current : pattern === "none" ? null : Array.isArray(pattern) ? { freq: "custom", byWeekday: [...new Set(pattern)].sort((a, b) => a - b) } : { freq: pattern };
  if (base === null) {
    if (end) throw new Refusal("Blok bez powtarzania nie ma until. Podaj repeat.");
    return null;
  }
  const last = end === "" ? undefined : (end ?? current?.until);
  return { freq: base.freq, ...(base.byWeekday && { byWeekday: base.byWeekday }), ...(last && { until: last }) };
}

// Rows ----------------------------------------------------------------------------------------------------------------

const ON_DAY = ["block_id", "occurrence_date"];
const blockPart = (...ids: (string | undefined)[]): Part => ({ table: "blocks", column: "id", values: ids });
const newExceptions = (id: string | undefined): Part => ({ table: "block_exceptions", column: "block_id", values: [id], key: ON_DAY });
const exceptionsOn = (blockId: string, dates: string[]): Part => ({ table: "block_exceptions", column: "occurrence_date", values: dates, key: ON_DAY, also: { block_id: blockId } });
const tasksOn = (blockId: string, date: string): Part => ({ table: "tasks", column: "block_id", values: [blockId], also: { occurrence_date: date } });
const statusOn = (blockId: string, date: string): Part => ({ table: "block_statuses", column: "block_id", values: [blockId], key: ON_DAY, also: { occurrence_date: date } });
// What else hangs on these blocks. Links before tasks: a project task would make the link by itself.
const childParts = (...ids: (string | undefined)[]): Part[] => [
  { table: "project_blocks", column: "block_id", values: ids, key: ["block_id"] },
  { table: "learn_course_blocks", column: "block_id", values: ids, key: ["block_id"] },
  { table: "habit_blocks", column: "block_id", values: ids, key: ["habit_id", "valid_from"] },
  { table: "tasks", column: "block_id", values: ids },
  { table: "block_statuses", column: "block_id", values: ids, key: ON_DAY },
];
// The days ahead that a trip skips are worked out again by the database (sync_trip_skips) as soon as the series is back.
// Written back by us they would count as days that the user has deleted (block_exception_taken_over).
const datesToRestore = (exceptions: ExceptionRow[], today: IsoDate) => exceptions.filter((e) => e.trip_id === null || e.occurrence_date < today).map((e) => e.occurrence_date);

// Blocks --------------------------------------------------------------------------------------------------------------

const REPEAT_GUIDE = 'repeat?: "none"|"daily"|"weekdays"|"weekly" albo lista dni [1–7] (1 = poniedziałek), until?: "RRRR-MM-DD" (ostatni dzień powtarzania)';

const newBlock = action({
  signature: `new_block { title: tekst, date: "RRRR-MM-DD", start: "GG:MM", minutes?: 15–1440 (bez tego ${DEFAULT_MINUTES}), ${REPEAT_GUIDE}, category?: nazwa, project?: nazwa, note?: tekst, remind?: true|false, tasks?: [tytuły] (w serii tylko na pierwszy dzień), evenIfBusy?: true } dodaje blok, też powtarzalny albo od razu z zadaniami`,
  schema: z.object({
    title: blockTitle,
    date: isoDateSchema,
    start,
    minutes: minutes.nullish(),
    repeat: repeat.nullish(),
    until: until.nullish(),
    category: z.string().max(60).nullish(),
    project: z.string().max(200).nullish(),
    note: note.nullish(),
    remind: z.boolean().nullish(),
    tasks: z.array(taskTitleSchema).max(50).nullish(),
    evenIfBusy: z.boolean().nullish(),
  }),
  async plan(input, env) {
    const { today } = env.clock;
    const recurrence = seriesFrom(input.repeat, input.until, null);
    const [category, project] = await Promise.all([categoryOf(env, input.category ?? ""), projectOf(env, input.project ?? "")]);
    const block = {
      title: input.title,
      categoryId: category?.id ?? null,
      date: normalizeSeriesStart(input.date, recurrence),
      startMin: minutesOf(input.start),
      durationMin: input.minutes ?? DEFAULT_MINUTES,
      recurrence,
      note: input.note ?? "",
      remind: input.remind ?? true,
      tasks: input.tasks ?? [],
      project: project && { id: project.id, origin: "calendar" as const },
    };
    const valid = createBlockSchema.safeParse(block);
    if (!valid.success) throw new Refusal(valid.error.issues[0].message);
    if (!input.evenIfBusy) await refuseClash(env, block);
    return {
      input: block,
      name: clean(block.title),
      after: [
        `${whenText(block, today)}, ${block.durationMin} min`,
        recurrence && repeatText(recurrence),
        category && clean(category.name),
        project && `projekt ${quoted(project.title)}`,
        block.tasks.length > 0 && `zadania: ${block.tasks.map((t) => clean(t)).join(", ")}`,
      ]
        .filter(Boolean)
        .join(" · "),
      title: "Blok dodany",
      openTitle: "Dodać blok?",
      link: link(block.date),
    };
  },
  scope: (_, id) => [blockPart(id), newExceptions(id), ...childParts(id)],
  run: (block) => createBlock(block),
});

const editBlock = action({
  signature: `edit_block { id: "#…", date?: "RRRR-MM-DD" (dzień serii), scope?: "this"|"following"|"all" (w serii wymagane: tylko ten dzień, ten i następne, cała seria razem z przeszłością), title?: tekst, category?: nazwa, project?: nazwa, note?: tekst, remind?: true|false, ${REPEAT_GUIDE}, start?: "GG:MM" i minutes?: liczba (tylko cała seria ze scope all; poza tym użyj change), evenIfBusy?: true } zmienia pola bloku, robi z niego serię, zmienia albo kończy powtarzanie (samo until wystarczy). "" w category, project, note i until usuwa wartość. Ze scope this da się zmienić tylko title. Zadania z dni, które wypadły z serii, znikają`,
  schema: z.object({
    id: refSchema,
    date: isoDateSchema.nullish(),
    scope: z.enum(["this", "following", "all"]).nullish(),
    title: blockTitle.nullish(),
    category: z.string().max(60).nullish(),
    project: z.string().max(200).nullish(),
    note: note.nullish(),
    remind: z.boolean().nullish(),
    repeat: repeat.nullish(),
    until: until.nullish(),
    start: start.nullish(),
    minutes: minutes.nullish(),
    evenIfBusy: z.boolean().nullish(),
  }),
  async plan({ id, date: day, scope: asked, evenIfBusy, ...input }, env) {
    const { today } = env.clock;
    const given = Object.entries(input).flatMap(([key, value]) => (value == null ? [] : [key]));
    const wanted: Scope | null = asked ?? (given.every((key) => key === "until") ? "all" : null);
    const { block, exceptions, occurrence, date } = await findBlock(env, id, day, wanted !== "this" && wanted !== "following");
    const current = seriesOf(block);
    if (current !== null && wanted === null) throw new Refusal(`Blok ${quoted(block.title)} powtarza się, więc podaj scope: this, following albo all. Gdy nie wiadomo, o które dni chodzi, zapytaj.`);
    const scope: Scope = current === null ? "all" : wanted!;
    if (scope === "this" && given.some((key) => key !== "title")) throw new Refusal("W jednym dniu serii da się tu zmienić tylko title. Inne pola: scope following albo all. Godzinę jednego dnia zmienia narzędzie change.");
    if ((input.start || input.minutes) && (current === null || scope !== "all")) throw new Refusal("Godzinę i długość zmienia narzędzie change. Tutaj tylko w całej serii, ze scope all.");

    const patch: BlockPatch = {};
    const changes: { before: string; after: string }[] = [];
    const set = (values: BlockPatch, before: string, after: string) => {
      Object.assign(patch, values);
      changes.push({ before, after });
    };
    const oldTitle = scope === "this" ? occurrence.title : block.title;
    if (input.title && input.title !== oldTitle) set({ title: input.title }, clean(oldTitle), clean(input.title));
    const noteText = (text: string | null) => (text?.trim() ? `notatka: ${clean(text)}` : "bez notatki");
    if (input.note != null && input.note.trim() !== (block.note ?? "").trim()) set({ note: input.note }, noteText(block.note), noteText(input.note));
    const remindText = (on: boolean) => `przypomnienie ${on ? "włączone" : "wyłączone"}`;
    if (input.remind != null && input.remind !== block.remind) set({ remind: input.remind }, remindText(block.remind), remindText(input.remind));
    if (input.category != null) {
      const category = await categoryOf(env, input.category);
      if ((category?.id ?? null) !== block.category_id) set({ categoryId: category?.id ?? null }, block.category_id ? "inna kategoria" : "bez kategorii", category ? `kategoria ${quoted(category.name)}` : "bez kategorii");
    }
    let isProjectLeft = false;
    if (input.project != null) {
      const [project, { data, error }] = await Promise.all([projectOf(env, input.project), env.supabase.from("project_blocks").select("project_id").eq("block_id", block.id).maybeSingle()]);
      check(error, "project link");
      if (project?.id !== data?.project_id) {
        set({ project: project && { id: project.id, origin: "calendar" } }, data ? "w innym projekcie" : "bez projektu", project ? `projekt ${quoted(project.title)}` : "bez projektu");
        isProjectLeft = data !== null;
      }
    }
    if (input.repeat != null || input.until != null) {
      const recurrence = seriesFrom(input.repeat, input.until, current);
      if (repeatText(recurrence) !== repeatText(current)) set({ recurrence }, repeatText(current), repeatText(recurrence));
    }
    const oldStart = startMinutes(block.start_local);
    const newTime = { startMin: input.start ? minutesOf(input.start) : oldStart, durationMin: input.minutes ?? block.duration_min };
    if (newTime.startMin + newTime.durationMin > 1440) throw new Refusal("Blok nie może przechodzić przez północ.");
    if (newTime.startMin !== oldStart || newTime.durationMin !== block.duration_min) {
      set(newTime, `${time(oldStart)}, ${block.duration_min} min`, `${time(newTime.startMin)}, ${newTime.durationMin} min`);
      const next = expandOccurrences([block], exceptions, today, addDays(today, 14)).find((o) => !o.modified);
      if (next && !evenIfBusy) await refuseClash(env, { date: next.date, ...newTime }, next.key);
    }
    if (changes.length === 0) throw new Refusal("Blok jest już taki, nie ma czego zmieniać.");

    const steps = planScopeChange({ block, occurrence, scope, patch });
    if (steps.kind === "reject") throw new Refusal(steps.message);
    const isSplit = steps.kind === "split";
    if (patch.recurrence) {
      const first = isSplit ? date : block.start_local.slice(0, 10);
      const begins = normalizeSeriesStart(first, patch.recurrence);
      // A one-off block would move off its day, away from its tasks
      if ((isSplit || current === null) && begins !== first) throw new Refusal(`Powtarzanie musi obejmować dzień ${first} (${WEEKDAYS_SHORT[weekdayOf(first)]}).`);
      if (patch.recurrence.until && patch.recurrence.until < begins) throw new Refusal("Koniec powtarzania nie może być przed początkiem. Całą serię usuwa delete_series.");
    }
    // Otherwise only the row of the block changes
    const isWide = isSplit || patch.recurrence !== undefined || patch.project !== undefined || patch.startMin !== undefined;
    if (isWide) await refuseUnlinked(env, await tasksIn(env, block.id));
    const where = current === null ? "" : scope === "this" ? `${dayText(date, today)}: ` : scope === "following" ? `od ${shortDay(date)}: ` : "cała seria: ";
    return {
      input: { blockId: block.id, date, scope, patch, isWide, isProjectLeft, dates: datesToRestore(exceptions, today) },
      name: clean(oldTitle),
      before: changes.map((c) => c.before).join(" · "),
      after: where + changes.map((c) => c.after).join(" · "),
      title: "Blok zmieniony",
      openTitle: "Zmienić blok?",
      link: link(occurrence.date),
      // The days that fall out of a series take their tasks and marks along
      needsClick: current !== null && patch.recurrence !== undefined,
    };
  },
  scope({ blockId, date, scope, isWide, dates }, id) {
    if (scope === "this") return [blockPart(blockId), exceptionsOn(blockId, [date]), tasksOn(blockId, date)];
    if (!isWide) return [blockPart(blockId)];
    return [blockPart(blockId, id), exceptionsOn(blockId, dates), newExceptions(id), ...childParts(blockId, id)];
  },
  async run({ blockId, date, scope, patch, isProjectLeft }) {
    const result = await changeOccurrence({ blockId, date, scope, patch });
    // As in the block dialog, open tasks of the former project leave the block. The block is saved by now, so a failure
    // here must not count as one of the whole: the id of a series that was split off would be lost.
    if (result.ok && isProjectLeft) await setBlockTasks({ blockId: result.id ?? blockId, date: result.date ?? date, taskIds: [], mode: "set" }).catch(() => null);
    return result;
  },
});

const deleteSeries = action({
  signature: 'delete_series { id: "#…" } przenosi do Kosza całą serię razem z przeszłością, zadaniami i oznaczeniami. Jeden dzień albo ten dzień i następne usuwa change',
  schema: z.object({ id: refSchema }),
  isRemoval: true,
  async plan({ id }, env) {
    const { block, exceptions, date } = await findBlock(env, id, null, true);
    if (block.recurrence === null) throw new Refusal("Ten blok się nie powtarza. Usuwa go narzędzie change.");
    await refuseUnlinked(env, await tasksIn(env, block.id));
    return {
      input: { blockId: block.id, date, dates: datesToRestore(exceptions, env.clock.today) },
      name: clean(block.title),
      before: `cała seria, ${repeatText(seriesOf(block))}`,
      title: "Seria usunięta",
      openTitle: "Usunąć całą serię?",
      link: { href: "/ustawienia/kosz", label: "Pokaż Kosz" },
    };
  },
  scope: ({ blockId, dates }) => [blockPart(blockId), exceptionsOn(blockId, dates), ...childParts(blockId), { table: "trash_items", column: "id", values: [blockId] }],
  run: ({ blockId, date }) => changeOccurrence({ blockId, date, scope: "all", delete: true }),
});

// Status --------------------------------------------------------------------------------------------------------------

const STATUS_TEXT = { done: "zrobiony", partial: "częściowo zrobiony", missed: "niezrobiony" } as const;
const statusText = (status: string | null | undefined, reason: string | null | undefined) =>
  status ? `${STATUS_TEXT[status as keyof typeof STATUS_TEXT]}${reason ? ` (${MISS_REASONS[reason as MissReason].toLowerCase()})` : ""}` : "bez oznaczenia";

const setStatus = action({
  signature: 'set_block_status { id: "#…", date?: "RRRR-MM-DD" (dzień serii), status: done|partial|missed|none, reason?: no_time|tired|unexpected|forgot (tylko missed) } oznacza blok, który już się zaczął; none zdejmuje oznaczenie. Zadań bloku nie odhacza',
  schema: z.object({ id: refSchema, date: isoDateSchema.nullish(), status: z.enum(["done", "partial", "missed", "none"]), reason: z.enum(["no_time", "tired", "unexpected", "forgot"]).nullish() }),
  async plan(input, env) {
    const { today } = env.clock;
    const { block, occurrence, date } = await findBlock(env, input.id, input.date);
    const status = input.status === "none" ? null : input.status;
    const reason = input.reason ?? null;
    if (reason && status !== "missed") throw new Refusal("reason pasuje tylko do statusu missed.");
    const isAhead = (clock: Env["clock"]) => occurrence.date > clock.today || (occurrence.date === clock.today && clock.nowMin < occurrence.startMin);
    if (isAhead(env.clock)) {
      const away = await awayClock(env.supabase, env.userId);
      if (!away || isAhead(away)) throw new Refusal(`Blok ${quoted(occurrence.title)} jeszcze się nie zaczął.`);
    }
    const { data: old, error } = await env.supabase.from("block_statuses").select("status, reason").eq("block_id", block.id).eq("occurrence_date", date).maybeSingle();
    check(error, "status");
    if ((old?.status ?? null) === status && (old?.reason ?? null) === reason) throw new Refusal(`Blok ${quoted(occurrence.title)} jest już ${statusText(status, reason)}.`);
    return {
      input: { blockId: block.id, date, status, reason },
      name: clean(occurrence.title),
      before: `${dayText(occurrence.date, today)}, ${statusText(old?.status, old?.reason)}`,
      after: statusText(status, reason),
      title: "Blok oznaczony",
      openTitle: "Oznaczyć blok?",
      link: link(occurrence.date),
    };
  },
  scope: ({ blockId, date }) => [statusOn(blockId, date)],
  run: (input) => setBlockStatus(input),
});

const moveRest = action({
  signature: 'move_rest_of_block { id: "#…", date?: "RRRR-MM-DD" (dzień serii), to: "RRRR-MM-DD", start: "GG:MM", evenIfBusy?: true } przenosi niezrobione zadania bloku do nowego bloku o tej samej nazwie, a ten oznacza jako zrobiony. Działa, gdy część zadań jest zrobiona',
  schema: z.object({ id: refSchema, date: isoDateSchema.nullish(), to: isoDateSchema, start, evenIfBusy: z.boolean().nullish() }),
  async plan(input, env) {
    const { today, nowMin } = env.clock;
    const { block, occurrence, date } = await findBlock(env, input.id, input.date);
    const to: Slot = { date: input.to, startMin: minutesOf(input.start), durationMin: occurrence.durationMin };
    if (to.date < today || (to.date === today && to.startMin < nowMin)) throw new Refusal("Wybierz termin w przyszłości.");
    if (to.startMin + to.durationMin > 1440) throw new Refusal("Blok nie może przechodzić przez północ.");
    const tasks = await tasksIn(env, block.id, date);
    const open = tasks.filter((t) => !t.done);
    if (open.length === 0 || open.length === tasks.length) throw new Refusal("To działa tylko wtedy, gdy część zadań jest zrobiona, a część nie. Cały blok przenosi change.");
    await refuseUnlinked(env, tasks);
    if (!input.evenIfBusy) await refuseClash(env, to);
    return {
      input: { blockId: block.id, date, to: { date: to.date, startMin: to.startMin } },
      name: clean(occurrence.title),
      before: dayText(occurrence.date, today),
      after: `zrobiony, a ${whenText(to, today)} reszta: ${open.map((t) => clean(t.title)).join(", ")}`,
      title: "Reszta przeniesiona",
      openTitle: "Przenieść resztę zadań?",
      link: link(to.date),
    };
  },
  scope: ({ blockId, date }, id) => [statusOn(blockId, date), blockPart(id), tasksOn(blockId, date), ...childParts(id)],
  run: (input) => moveOccurrence({ ...input, scope: "rest" }),
});

// Tasks ---------------------------------------------------------------------------------------------------------------

const taskDay = (t: TaskRow) => t.due_date ?? t.occurrence_date;

const addTasks = action({
  signature: 'add_block_tasks { id: "#…" (blok), date?: "RRRR-MM-DD" (dzień serii), titles: [tytuły] } dodaje zadania do bloku w tym dniu',
  schema: z.object({ id: refSchema, date: isoDateSchema.nullish(), titles: z.array(taskTitleSchema).min(1).max(30) }),
  async plan(input, env) {
    const { block, occurrence, date } = await findBlock(env, input.id, input.date);
    return {
      input: { blockId: block.id, date, titles: input.titles },
      name: clean(occurrence.title),
      before: dayText(occurrence.date, env.clock.today),
      after: `nowe zadania: ${input.titles.map((t) => clean(t)).join(", ")}`,
      title: input.titles.length === 1 ? "Zadanie dodane" : "Zadania dodane",
      openTitle: "Dodać zadania?",
      link: link(occurrence.date),
    };
  },
  scope: ({ blockId, date }) => [tasksOn(blockId, date)],
  async run({ blockId, date, titles }) {
    for (const title of titles) {
      const result = await addTask({ blockId, date, title });
      if (!result.ok) return result;
    }
    return { ok: true };
  },
});

const editTasks = action({
  signature: 'edit_block_tasks { tasks: [{ id: "#…" (zadanie), title?: tekst, done?: true|false }] } zmienia nazwy zadań w blokach, odhacza je i cofa odhaczenie. Zadanie projektu zmienia się też w projekcie',
  schema: z.object({ tasks: z.array(z.object({ id: refSchema, title: taskTitleSchema.nullish(), done: z.boolean().nullish() })).min(1).max(50) }),
  async plan({ tasks }, env) {
    const found = await findTasks(env, tasks.map((t) => t.id));
    const items = found.flatMap((row, i) => {
      const { title, done } = tasks[i];
      // Ticking again would change the time of the first tick
      const change: { title?: string; done?: boolean } = { ...(title && title !== row.title && { title }), ...(done != null && done !== row.done && { done }) };
      return Object.keys(change).length > 0 ? [{ row, change }] : [];
    });
    if (items.length === 0) throw new Refusal("Te zadania są już takie, nie ma czego zmieniać.");
    const linked = items.flatMap(({ row }) => row.project_task_id ?? []);
    let projects: string[] = [];
    if (linked.length > 0) {
      const { data, error } = await env.supabase.from("project_tasks").select("project_id").in("id", linked);
      check(error, "project tasks");
      projects = [...new Set((data ?? []).map((t) => t.project_id))];
    }
    const text = (title: string, done: boolean) => `${clean(title)}${done ? " (zrobione)" : ""}`;
    return {
      input: { items: items.map(({ row, change }) => ({ id: row.id, ...change })), linked, projects, today: env.clock.today },
      name: items.length === 1 ? clean(items[0].row.title) : `Zadania (${items.length})`,
      before: items.map(({ row }) => text(row.title, row.done)).join(", "),
      after: items.map(({ row, change }) => text(change.title ?? row.title, change.done ?? row.done)).join(", "),
      title: items.length === 1 ? "Zadanie zmienione" : "Zadania zmienione",
      openTitle: "Zmienić zadania?",
      link: link(taskDay(items[0].row)),
    };
  },
  // The project task, the log of the project and other copies of the task follow by database triggers. The copies come
  // last: a task written back takes over the state that the project task has at that moment.
  scope: ({ items, linked, projects, today }) => [
    // Before the tasks: then the trigger between them finds both sides equal and writes nothing more into the log
    { table: "project_tasks", column: "id", values: linked },
    { table: "project_log", column: "project_id", values: projects, also: { day: today } },
    { table: "tasks", column: "id", values: items.map((t) => t.id) },
    { table: "tasks", column: "project_task_id", values: linked },
  ],
  async run({ items }) {
    for (const { id, title, done } of items) {
      if (title !== undefined) {
        const result = await renameTask({ id, title });
        if (!result.ok) return result;
      }
      if (done !== undefined) {
        const result = await toggleTask({ id, done });
        if (!result.ok) return result;
      }
    }
    return { ok: true };
  },
});

const moveTasks = action({
  signature: 'move_block_tasks { tasks: ["#…"] (zadania), to: "#…" (blok), date?: "RRRR-MM-DD" (dzień serii, do którego trafią) } przenosi zadania do innego bloku albo na inny dzień serii',
  schema: z.object({ tasks: z.array(refSchema).min(1).max(50), to: refSchema, date: isoDateSchema.nullish() }),
  async plan(input, env) {
    const { today } = env.clock;
    const [found, { block, occurrence, date }] = await Promise.all([findTasks(env, input.tasks), findBlock(env, input.to, input.date)]);
    const tasks = found.filter((t) => t.block_id !== block.id || t.occurrence_date !== date);
    if (tasks.length === 0) throw new Refusal("Te zadania są już w tym bloku.");
    await refuseUnlinked(env, tasks);
    return {
      input: { ids: tasks.map((t) => t.id), blockId: block.id, date, due: occurrence.date },
      name: tasks.length === 1 ? clean(tasks[0].title) : `Zadania (${tasks.length})`,
      before: tasks.map((t) => `${clean(t.title)}, ${dayText(taskDay(t), today)}`).join("; "),
      after: `${quoted(occurrence.title)}, ${dayText(occurrence.date, today)}`,
      title: tasks.length === 1 ? "Zadanie przeniesione" : "Zadania przeniesione",
      openTitle: "Przenieść zadania?",
      link: link(occurrence.date),
    };
  },
  // A project task links its new block to the project
  scope: ({ ids, blockId }) => [
    { table: "tasks", column: "id", values: ids },
    { table: "project_blocks", column: "block_id", values: [blockId], key: ["block_id"] },
  ],
  async run({ ids, blockId, date, due }, { supabase, userId }) {
    const { data, error } = await supabase.from("tasks").update({ block_id: blockId, occurrence_date: date, due_date: due }).in("id", ids).eq("user_id", userId).select("id");
    if (error || data.length < ids.length) return { ok: false };
    for (const path of ["/kalendarz", "/dzis", "/nawyki", "/projekty"]) revalidatePath(path);
    revalidatePath("/projekty/[id]", "page");
    return { ok: true };
  },
});

const deleteTasks = action({
  signature: 'delete_block_tasks { tasks: ["#…"] } usuwa zadania z bloków; zadanie projektu zostaje w projekcie',
  schema: z.object({ tasks: z.array(refSchema).min(1).max(50) }),
  isRemoval: true,
  async plan(input, env) {
    const tasks = await findTasks(env, input.tasks);
    await refuseUnlinked(env, tasks);
    return {
      input: { ids: tasks.map((t) => t.id) },
      name: tasks.length === 1 ? clean(tasks[0].title) : `Zadania (${tasks.length})`,
      before: tasks.map((t) => `${clean(t.title)}, ${dayText(taskDay(t), env.clock.today)}`).join("; "),
      title: tasks.length === 1 ? "Zadanie usunięte" : "Zadania usunięte",
      openTitle: tasks.length === 1 ? "Usunąć zadanie?" : "Usunąć zadania?",
      link: link(taskDay(tasks[0])),
    };
  },
  scope: ({ ids }) => [{ table: "tasks", column: "id", values: ids }],
  async run({ ids }) {
    for (const id of ids) {
      const result = await deleteTask({ id });
      if (!result.ok) return result;
    }
    return { ok: true };
  },
});

// Categories ----------------------------------------------------------------------------------------------------------

const colorName = (hex: string) => CATEGORY_COLORS.find((c) => c.hex === hex)?.name.toLowerCase() ?? "inny kolor";
const COLOR_NAMES = CATEGORY_COLORS.map((c) => c.name.toLowerCase());

const saveCategory = action({
  signature: `save_block_category { id?: "#…", name?: tekst do 30 znaków, color?: ${COLOR_NAMES.join("|")}, hidden?: true|false i move?: "up"|"down" (oba tylko dla istniejącej) } tworzy kategorię bloków albo zmienia istniejącą; hidden ukrywa jej bloki w Kalendarzu`,
  schema: z.object({ id: refSchema.nullish(), name: z.string().trim().min(1).max(30).nullish(), color: z.string().max(20).nullish(), hidden: z.boolean().nullish(), move: z.enum(["up", "down"]).nullish() }),
  async plan(input, env) {
    const found = input.id ? await byRef(env, "categories", input.id, "kategoria") : null;
    const { data, error } = await env.supabase.from("categories").select("*").eq("user_id", env.userId).order("position", { ascending: true });
    check(error, "categories");
    const all = data ?? [];
    const taken = [...all, ...newCategories(env)];
    const { move } = input;
    const picked = input.color ? CATEGORY_COLORS.find((c) => plain(c.name) === plain(input.color!))?.hex : undefined;
    if (input.color && !picked) throw new Refusal(`Nie ma takiego koloru. Są: ${COLOR_NAMES.join(", ")}.`);
    if (input.name && taken.some((c) => c.id !== found?.id && plain(c.name) === plain(input.name!))) throw new Refusal(`Kategoria ${quoted(input.name)} już jest, więc jej nie dodawaj. Blokom przypisz ją po nazwie, polem category.`);
    if (!found && !input.name) throw new Refusal("Nowa kategoria potrzebuje name, a zmiana istniejącej id.");
    if (!found && (input.hidden != null || move)) throw new Refusal("hidden i move działają tylko dla istniejącej kategorii. Najpierw ją dodaj.");
    if (found?.is_system && (input.name || picked)) throw new Refusal("Nazwy i koloru tej kategorii nie można zmienić. Można ją ukryć albo przesunąć.");
    const place = all.findIndex((c) => c.id === found?.id);
    if (move && place === (move === "up" ? 0 : all.length - 1)) throw new Refusal("Ta kategoria jest już na brzegu listy.");

    const name = input.name && input.name !== found?.name ? input.name : undefined;
    const isFree = (hex: string) => !taken.some((c) => c.color === hex);
    const color = found ? (picked === found.color ? undefined : picked) : (picked ?? CATEGORY_COLORS.find((c) => isFree(c.hex))?.hex ?? CATEGORY_COLORS[0].hex);
    const hidden = input.hidden != null && input.hidden !== found?.hidden ? input.hidden : undefined;
    if (!name && !color && hidden === undefined && !move) throw new Refusal("Kategoria jest już taka, nie ma czego zmieniać.");
    return {
      // The id is known before the row, so that the next actions of the request can use it
      input: { id: found?.id ?? null, ...(!found && { newId: crypto.randomUUID() as string }), ...(name && { name }), ...(color && { color }), ...(hidden !== undefined && { hidden }), ...(move && { move, userId: env.userId }) },
      name: clean(found?.name ?? input.name!),
      before: found ? `${colorName(found.color)}${found.hidden ? ", ukryta" : ""}` : "",
      after: [found && name && clean(name), color && colorName(color), hidden !== undefined && (hidden ? "ukryta" : "widoczna"), move && (move === "up" ? "wyżej na liście" : "niżej na liście")].filter(Boolean).join(" · "),
      title: found ? "Kategoria zmieniona" : "Kategoria dodana",
      openTitle: found ? "Zmienić kategorię?" : "Dodać kategorię?",
      link: categoriesLink,
    };
  },
  // Moving one numbers all of them again
  scope: (c, id) => [
    { table: "categories", column: "id", values: [c.id ?? c.newId ?? id] },
    { table: "categories", column: "user_id", values: [c.userId] },
  ],
  async run({ id, newId, name, color, hidden, move }) {
    if (id === null) return createCategory({ id: newId, name: name!, color: color! });
    if (name !== undefined || color !== undefined) {
      const result = await updateCategory({ id, name, color });
      if (!result.ok) return result;
    }
    if (hidden !== undefined) {
      const result = await setCategoryHidden({ id, hidden });
      if (!result.ok) return result;
    }
    return move ? moveCategory({ id, dir: move === "up" ? -1 : 1 }) : { ok: true };
  },
});

// As many rows as one read returns
const MAX_BLOCKS = 1000;

const removeCategory = action({
  signature: 'delete_block_category { id: "#…" } usuwa kategorię; jej bloki zostają bez kategorii',
  schema: z.object({ id: refSchema }),
  isRemoval: true,
  async plan({ id }, env) {
    const category = await byRef(env, "categories", id, "kategoria");
    if (category.is_system) throw new Refusal("Tej kategorii nie można usunąć. Można ją ukryć.");
    const [blocks, learn, projects] = await Promise.all([
      env.supabase.from("blocks").select("id").eq("user_id", env.userId).eq("category_id", category.id).limit(MAX_BLOCKS),
      env.supabase.from("learn_settings").select("user_id").eq("user_id", env.userId).eq("category_id", category.id),
      env.supabase.from("project_settings").select("user_id").eq("user_id", env.userId).eq("category_id", category.id),
    ]);
    check(blocks.error ?? learn.error ?? projects.error, "uses of the category");
    const used = (blocks.data ?? []).map((b) => b.id);
    if (used.length === MAX_BLOCKS) throw new Refusal("Ta kategoria ma za dużo bloków, żeby dało się to cofnąć. Można ją usunąć w Ustawieniach kalendarza.");
    return {
      input: { id: category.id, blocks: used, learn: (learn.data ?? []).map((s) => s.user_id), projects: (projects.data ?? []).map((s) => s.user_id) },
      name: clean(category.name),
      before: used.length > 0 ? `bloki i serie, które zostaną bez kategorii: ${used.length}` : "bez bloków",
      title: "Kategoria usunięta",
      openTitle: "Usunąć kategorię?",
      link: categoriesLink,
    };
  },
  // The database takes the category off everything that had it
  scope: ({ id, blocks, learn, projects }) => [
    { table: "categories", column: "id", values: [id] },
    { table: "blocks", column: "id", values: blocks },
    { table: "learn_settings", column: "user_id", values: learn, key: ["user_id"] },
    { table: "project_settings", column: "user_id", values: projects, key: ["user_id"] },
  ],
  run: ({ id }) => deleteCategory({ id }),
});

// The list ------------------------------------------------------------------------------------------------------------

const MAX_LINES = 60;
// Of one series
const MAX_DAYS = 20;

export const calendar: AppModule = {
  actions: {
    new_block: newBlock,
    edit_block: editBlock,
    delete_series: deleteSeries,
    set_block_status: setStatus,
    move_rest_of_block: moveRest,
    add_block_tasks: addTasks,
    edit_block_tasks: editTasks,
    move_block_tasks: moveTasks,
    delete_block_tasks: deleteTasks,
    save_block_category: saveCategory,
    delete_block_category: removeCategory,
  },
  async always(env) {
    const { data, error } = await env.supabase.from("categories").select("*").eq("user_id", env.userId).order("position", { ascending: true });
    check(error, "categories");
    return (data ?? []).map((c) => `${refOf(c.id)} kategoria ${quoted(c.name)} (${colorName(c.color)}${c.hidden ? ", ukryta" : ""}${c.is_system ? ", stała" : ""})`);
  },
  async list(env, { from, to, name }) {
    const { today } = env.clock;
    const first = from ?? (to ? addDays(to, -61) : addDays(today, name ? -180 : -3));
    const wanted = to ?? (from ? addDays(from, 61) : addDays(today, name ? 60 : 14));
    const longest = addDays(first, name ? 366 : 61);
    const last = wanted < longest ? wanted : longest;
    const [data, links] = await Promise.all([
      loadCalendar(env.supabase, env.userId, { from: first, to: last }, undefined, today, { withStatuses: true }),
      env.supabase.from("project_blocks").select("block_id").eq("user_id", env.userId),
    ]);
    check(links.error, "project links");
    // The name of the project belongs to the Projects module, which may be off
    const inProject = new Set((links.data ?? []).map((l) => l.block_id));
    const names = new Map(data.categories.map((c) => [c.id, c.name]));
    const statuses = new Map(data.statuses.map((s) => [`${s.blockId}:${s.date}`, s]));
    const occurrences = expandOccurrences(data.blocks, data.exceptions, first, last);

    const detailsOf = (o: Occurrence) => {
      const status = statuses.get(o.key);
      const tasks = data.tasks.filter((t) => `${t.block_id}:${t.occurrence_date}` === o.key).map((t) => `${refOf(t.id)} ${quoted(t.title)}${t.done ? " (zrobione)" : ""}`);
      return [status?.status && statusText(status.status, status.reason), tasks.length > 0 && `zadania: ${tasks.join(", ")}`].filter(Boolean).join(", ");
    };
    const distance = (date: string) => Math.abs(Date.parse(date) - Date.parse(today));
    const blockLine = (b: BlockRow, own: Occurrence[]) => {
      const series = seriesOf(b);
      const begins = b.start_local.slice(0, 10);
      const at = time(startMinutes(b.start_local));
      const days = own.flatMap((o) => {
        const date = o.key.slice(-10);
        const moved = o.modified && [o.title !== b.title && quoted(o.title), o.date !== date && `przeniesiony na ${o.date}`, `${time(o.startMin)}, ${o.durationMin} min`].filter(Boolean).join(" ");
        const text = [moved, detailsOf(o)].filter(Boolean).join(", ");
        return series && text ? [{ date, text }] : [];
      });
      const near = days.sort((x, y) => distance(x.date) - distance(y.date)).slice(0, MAX_DAYS).sort((x, y) => x.date.localeCompare(y.date));
      return [
        `${refOf(b.id)} blok ${quoted(b.title)}`,
        series ? `${repeatText(series)}${series.freq === "weekly" ? ` (${WEEKDAYS_SHORT[weekdayOf(begins)]})` : ""}, ${at}` : `${shortDay(begins)} (${begins}) ${at}`,
        `${b.duration_min} min`,
        b.category_id ? `kategoria ${quoted(names.get(b.category_id) ?? "")}` : "bez kategorii",
        inProject.has(b.id) && "w projekcie",
        b.remind && "przypomnienie",
        b.note && `notatka: ${clean(b.note)}`,
        !series && detailsOf(own[0]),
        near.length > 0 && `dni: ${near.map((d) => `${d.date} ${d.text}`).join("; ")}`,
      ]
        .filter(Boolean)
        .join(", ");
    };
    // In the order of their first occurrence
    const lines = [...new Set(occurrences.map((o) => o.blockId))].map((id) => blockLine(data.blocks.find((b) => b.id === id)!, occurrences.filter((o) => o.blockId === id))).filter((line) => plain(line).includes(plain(name ?? "")));
    return lines.length > MAX_LINES ? [...lines.slice(0, MAX_LINES), `I jeszcze ${lines.length - MAX_LINES}. Zawęź okres albo podaj nazwę.`] : lines;
  },
};
