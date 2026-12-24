// Arguments of status-actions.ts, apart from it because a "use server" file exports only actions. The phone's list of
// functions checks them too.
import { z } from "zod";

import { idSchema, isoDateSchema, taskTitleSchema } from "@/features/calendar/schemas";

export const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";

const reasonSchema = z.enum(["no_time", "tired", "unexpected", "forgot"]).nullable().optional();
const slotSchema = z.object({ date: isoDateSchema, startMin: z.number().int().min(0).max(1439) });

export const setBlockStatusSchema = z
  .object({
    blockId: idSchema,
    date: isoDateSchema,
    status: z.enum(["done", "partial", "missed"]).nullable(),
    reason: reasonSchema,
    at: z.iso.datetime().optional(),
  })
  .refine((s) => !s.reason || s.status === "missed", { message: SAVE_ERROR });

export const moveOccurrenceSchema = z.object({
  blockId: idSchema,
  date: isoDateSchema,
  to: slotSchema,
  scope: z.enum(["all", "rest"]),
  newId: idSchema.optional(),
});

export const saveDaySummarySchema = z.object({
  items: z
    .array(
      z
        .object({
          blockId: idSchema,
          date: isoDateSchema,
          status: z.enum(["done", "missed", "move"]),
          reason: reasonSchema,
          to: slotSchema.optional(),
          // "rest" moves only the open tasks; missing = the whole block
          scope: z.enum(["all", "rest"]).optional(),
          newId: idSchema.optional(),
        })
        .refine((p) => (!p.reason || p.status === "missed") && (p.status !== "move" || p.to !== undefined), {
          message: SAVE_ERROR,
        }),
    )
    .min(1)
    .max(200),
});

const prevStatusSchema = z
  .object({
    status: z.enum(["done", "partial", "missed"]).nullable(),
    reason: reasonSchema.transform((reason) => reason ?? null),
    decidedAt: z.string().max(40).nullable(),
    moves: z.number().int().min(0).max(999),
    movedAt: z.string().max(40).nullable(),
  })
  .nullable();

export const occurrenceKeySchema = z.object({ blockId: idSchema, date: isoDateSchema });

export const finishBlockSchema = occurrenceKeySchema.extend({
  status: z.enum(["done", "partial", "missed"]),
  // Open tasks: move to the occurrence `to` or delete
  rest: z
    .discriminatedUnion("kind", [
      z.object({ kind: z.literal("move"), to: occurrenceKeySchema }),
      z.object({ kind: z.literal("delete") }),
    ])
    .nullable(),
});

// A task deleted by finishBlock (to be restored with the same id)
const deletedTaskSchema = z.object({
  id: idSchema,
  title: taskTitleSchema,
  done: z.boolean(),
  done_at: z.string().max(40).nullable(),
  position: z.number().int(),
  due_date: isoDateSchema.nullable(),
  // Missing in data from a tab opened before the Projects deploy (the same for `pinned`)
  project_task_id: idSchema.nullish(),
});

export const undoFinishSchema = occurrenceKeySchema.extend({
  undo: z.object({
    status: prevStatusSchema,
    movedIds: z.array(idSchema).max(200),
    dueDate: isoDateSchema,
    deleted: z.array(deletedTaskSchema).max(200),
    // A block without a project that got linked by a moved project task
    pinned: idSchema.nullish(),
  }),
});

export type FinishUndo = z.infer<typeof undoFinishSchema>["undo"];

export const restoreSchema = occurrenceKeySchema.extend({
  to: slotSchema.extend({ durationMin: z.number().int().min(5).max(1440) }),
  // undefined = the status is left alone
  status: prevStatusSchema.optional(),
});

export const undoMovedRestSchema = occurrenceKeySchema.extend({ newId: idSchema, dueDate: isoDateSchema, status: prevStatusSchema });

export const templateSchema = z.object({ items: z.array(occurrenceKeySchema).min(1).max(50) });
