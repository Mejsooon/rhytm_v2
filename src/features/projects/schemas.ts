// A mirror of the rules from the migration `20261223100000_projekty.sql`. What depends on the saved project (a long
// name, a past due date, the repo, milestones, the series) is checked by the actions.
import { z } from "zod";

import { idSchema, isoDateSchema } from "@/features/calendar/schemas";
import { SAVE_ERROR } from "@/features/pages/messages";

export { idSchema };

export const NO_DAYS = "Wybierz przynajmniej jeden dzień.";
export const BAD_TIME = "Wpisz godzinę jako gg:mm. Blok musi skończyć się przed północą.";
export const AREA_TAKEN = "Taki obszar już jest.";

export const BAD_REPO = "Wpisz np. sieci-lab, Mejsooon/sieci-lab albo framer.com/strona — bez spacji.";
// Only for a new project; editing just forbids spaces
export const repoOk = (r: string) => /^[\w.-]+(\/[\w.-]+)?$/.test(r) || /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(r);

const integer = (min: number, max: number, error: string) => z.number(error).int(error).min(min, error).max(max, error);

export const projectInputSchema = z.object({
  title: z.string().trim().min(1, "Podaj nazwę projektu."),
  areaId: z.uuid("Wybierz obszar z listy."),
  status: z.enum(["plan", "wip", "hold", "done"]),
  start: isoDateSchema.nullable(),
  due: isoDateSchema.nullable(),
  repo: z.string().trim(),
  description: z.string().trim().max(2000, "Opis może mieć maksymalnie 2000 znaków."),
  planHours: integer(1, 40, "Plan od 1 do 40 godzin w tygodniu."),
  series: z
    .object({
      days: z
        .array(integer(1, 7, SAVE_ERROR))
        .min(1, NO_DAYS)
        .refine((d) => new Set(d).size === d.length, SAVE_ERROR),
      startMin: integer(0, 1439, BAD_TIME),
    })
    .nullable(),
  milestones: z.array(
    z.object({
      id: idSchema.nullable(),
      name: z.string().trim().max(80, "Nazwa kamienia może mieć maksymalnie 80 znaków."),
      from: isoDateSchema,
      to: isoDateSchema,
    }),
  ),
});

// A mirror of ProjectChange from project-change.ts
const leave = z.object({ closeOpen: z.boolean(), removeCalendar: z.boolean() }).optional();
export const projectChangeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("status"), to: z.enum(["plan", "wip", "hold", "done"]), leave }),
  z.object({ kind: z.literal("edit"), values: projectInputSchema, leave }),
  z.object({ kind: z.literal("delete"), leave }),
]);

// freeSlots gives at most 14
export const slotsSchema = z
  .array(z.object({ date: isoDateSchema, startMin: integer(0, 1440 - 120, SAVE_ERROR) }))
  .min(1, SAVE_ERROR)
  .max(14, SAVE_ERROR);

export const taskStatusSchema = z.enum(["todo", "doing", "done"]);
const taskBlockSchema = z
  .object({
    date: isoDateSchema,
    startMin: integer(0, 1439, "Podaj godziny gg:mm, koniec po początku."),
    endMin: integer(0, 1440, "Podaj godziny gg:mm, koniec po początku."),
  })
  .refine((b) => b.endMin > b.startMin, { error: "Podaj godziny gg:mm, koniec po początku.", abort: true })
  .refine((b) => b.endMin - b.startMin >= 15, "Blok musi trwać co najmniej 15 minut.")
  .nullable();
export const taskInputSchema = z.object({
  title: z.string().trim().min(1, "Wpisz nazwę zadania.").max(200, "Nazwa zadania może mieć maksymalnie 200 znaków."),
  milestoneId: idSchema.nullable(),
  status: taskStatusSchema,
  priority: z.enum(["hi", "mid", "lo"]),
  due: isoDateSchema.nullable(),
  note: z.string().max(5000, "Notatka może mieć maksymalnie 5000 znaków."),
  block: taskBlockSchema,
});
// The task as the dialog saw it when it opened
export const taskSeenSchema = z.object({ updatedAt: z.string(), block: taskBlockSchema });

export const areaInputSchema = z.object({
  id: idSchema.nullable(),
  name: z
    .string()
    .trim()
    .min(1, "Wpisz nazwę obszaru.")
    .max(30, "Nazwa może mieć maksymalnie 30 znaków.")
    // the name of the filter
    .refine((n) => n.toLowerCase() !== "wszystkie", AREA_TAKEN),
});

// Undo comes back from the browser: the result of save_project and delete_project_area. Dates stay text (microseconds).
const timestamp = z.iso.datetime({ offset: true });
const rows = z.array(z.looseObject({}));
const zId = z.looseObject({ id: idSchema });
export const projectUndoSchema = z
  .looseObject({
    id: idSchema,
    created: z.boolean(),
    saved_at: timestamp,
    before: zId.nullable(),
    milestones: z.array(zId).nullable(),
    tasks_before: z.array(zId),
    tasks_after: z.record(idSchema, timestamp),
    tasks_created: z.array(idSchema),
    log_ids: z.array(idSchema),
    blocks_before: z.array(z.looseObject({ block: zId, exceptions: rows, tasks: rows, statuses: rows, habit_blocks: rows })),
    blocks_created: z.array(idSchema),
    habits_before: rows,
    titles_before: z.record(idSchema, z.string()),
  })
  .refine((u) => !u.created || u.before === null);

export const areaUndoSchema = z.looseObject({
  area: z.looseObject({ id: idSchema, name: z.string() }),
  to: idSchema,
  projects: z.array(z.looseObject({ id: idSchema, old_at: timestamp, new_at: timestamp })),
});

const placedTaskSchema = z.object({ id: idSchema, block_id: idSchema, occurrence_date: isoDateSchema, due_date: isoDateSchema.nullable() });
export const blockTasksUndoSchema = z.object({
  inserted: z.array(idSchema).max(500),
  moved: z.array(placedTaskSchema).max(500),
  deleted: z.array(placedTaskSchema.extend({ title: z.string().min(1).max(200), position: z.number().int(), project_task_id: idSchema.nullable(), done: z.boolean().optional(), done_at: timestamp.nullable().optional() })).max(500),
});
export type BlockTasksUndo = z.infer<typeof blockTasksUndoSchema>;

export const blockTasksSchema = z.object({
  blockId: idSchema,
  // The ORIGINAL date of the occurrence
  date: isoDateSchema,
  taskIds: z.array(idSchema).max(200),
  // add: pins to the list; set: the project's list is to be exactly this, and other projects' tasks leave the block
  mode: z.enum(["add", "set"]),
});
