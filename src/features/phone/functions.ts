import "server-only";

import { z } from "zod";

import { changeOccurrence, createBlock } from "@/features/calendar/actions";
import { changeOccurrenceSchema, createBlockSchema, idSchema, isoDateSchema } from "@/features/calendar/schemas";
import { changeEntries } from "@/features/food/entry-actions";
import { opsSchema } from "@/features/food/schemas";
import { createHabit, deleteSleepLog, discardHabit, saveSleepLog } from "@/features/habits/actions";
import { habitInputSchema, sleepInputSchema } from "@/features/habits/schemas";
import { confirmStart } from "@/features/health/actions";
import { restoreAccount } from "@/features/settings/account-actions";
import { planGymSession, saveRun } from "@/features/sport/actions";
import { saveActivity } from "@/features/sport/activity-actions";
import { activityInputSchema, deleteItemsSchema, gymPlanSchema, runInputSchema, sessionBeforeSchema } from "@/features/sport/schemas";
import { deleteItems, undoSession } from "@/features/sport/session-actions";
import { setFirstStepsHidden } from "@/features/today/actions";
import { extendOccurrence, finishBlock, insertFromTemplate, moveOccurrence, restoreOccurrence, saveDaySummary, undoFinishBlock, undoMovedRest } from "@/features/today/status-actions";
import { finishBlockSchema, moveOccurrenceSchema, occurrenceKeySchema, restoreSchema, saveDaySummarySchema, templateSchema, undoFinishSchema, undoMovedRestSchema } from "@/features/today/status-schemas";
import { addTripExpense, deleteTripExpense, payBooking, toggleItem, undoTrip } from "@/features/travel/actions";
import { expenseSchema } from "@/features/travel/schemas";
import type { PhoneAccount } from "./check-phone";
import type { AccountStage, PhoneFunctions } from "./contract";
import { changeSchema, saveChange } from "./save-change";
import { loadPhoneToday } from "./today";

export type PhoneFunction<Args extends unknown[] = unknown[], Result = unknown> = {
  // Account stages in which the function may run
  stages: readonly AccountStage[];
  args: z.ZodType<Args>;
  run(args: Args, account: PhoneAccount): Promise<Result>;
};

type PhoneList = { [Name in keyof PhoneFunctions]: PhoneFunction<Parameters<PhoneFunctions[Name]>, ReturnType<PhoneFunctions[Name]>> };

// The action parses its input again, and its schema turns an empty note into null, which it does not take
const withNote = <Input extends { note: string | null }>(input: Input) => ({ ...input, note: input.note ?? "" });
const newBlockSchema = createBlockSchema.transform(withNote);

// The only functions that the phone can call. A new one needs a schema for its arguments and an entry in contract.ts.
export const PHONE_FUNCTIONS: PhoneList = {
  accountState: {
    stages: ["start", "onboarding", "deleting", "active"],
    args: z.tuple([]),
    run: async (_args, { stage, deletionRequestedAt, isOnboarded }) => ({ stage, deletionRequestedAt, isOnboarded }),
  },
  confirmStart: {
    stages: ["start"],
    args: z.tuple([z.strictObject({ isOldEnough: z.boolean(), healthConsent: z.boolean() })]),
    run: ([input]) => confirmStart(input),
  },
  restoreAccount: {
    stages: ["deleting"],
    args: z.tuple([]),
    run: () => restoreAccount(),
  },
  saveChange: {
    stages: ["active"],
    args: z.tuple([changeSchema]),
    run: ([change], { supabase }) => saveChange(supabase, change),
  },
  today: { stages: ["active"], args: z.tuple([]), run: (_args, { supabase, userId }) => loadPhoneToday(supabase, userId) },
  finishBlock: { stages: ["active"], args: z.tuple([finishBlockSchema]), run: ([input]) => finishBlock(input) },
  undoFinishBlock: { stages: ["active"], args: z.tuple([undoFinishSchema]), run: ([input]) => undoFinishBlock(input) },
  extendOccurrence: { stages: ["active"], args: z.tuple([occurrenceKeySchema]), run: ([input]) => extendOccurrence(input) },
  moveOccurrence: { stages: ["active"], args: z.tuple([moveOccurrenceSchema]), run: ([input]) => moveOccurrence(input) },
  restoreOccurrence: { stages: ["active"], args: z.tuple([restoreSchema]), run: ([input]) => restoreOccurrence(input) },
  insertFromTemplate: { stages: ["active"], args: z.tuple([templateSchema]), run: ([input]) => insertFromTemplate(input) },
  createBlock: { stages: ["active"], args: z.tuple([newBlockSchema]), run: ([input]) => createBlock(input) },
  changeOccurrence: { stages: ["active"], args: z.tuple([changeOccurrenceSchema]), run: ([input]) => changeOccurrence(input) },
  setFirstStepsHidden: { stages: ["active"], args: z.tuple([z.boolean()]), run: ([hidden]) => setFirstStepsHidden(hidden) },
  payBooking: { stages: ["active"], args: z.tuple([idSchema, idSchema]), run: ([tripId, bookingId]) => payBooking(tripId, bookingId) },
  toggleItem: { stages: ["active"], args: z.tuple([idSchema, idSchema, z.boolean()]), run: ([tripId, itemId, done]) => toggleItem(tripId, itemId, done) },
  createHabit: { stages: ["active"], args: z.tuple([habitInputSchema, z.strictObject({ fitToday: z.boolean().optional() })]), run: ([input, options]) => createHabit(input, options) },
  discardHabit: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => discardHabit(id) },
  saveSleepLog: { stages: ["active"], args: z.tuple([sleepInputSchema]), run: ([input]) => saveSleepLog(input) },
  deleteSleepLog: { stages: ["active"], args: z.tuple([isoDateSchema]), run: ([date]) => deleteSleepLog(date) },
  saveRun: { stages: ["active"], args: z.tuple([runInputSchema.transform(withNote)]), run: ([input]) => saveRun(input) },
  planGymSession: { stages: ["active"], args: z.tuple([gymPlanSchema]), run: ([input]) => planGymSession(input) },
  saveActivity: { stages: ["active"], args: z.tuple([activityInputSchema.transform(withNote)]), run: ([input]) => saveActivity(input) },
  undoSession: { stages: ["active"], args: z.tuple([idSchema, sessionBeforeSchema]), run: ([id, before]) => undoSession(id, before) },
  deleteItems: { stages: ["active"], args: z.tuple([deleteItemsSchema]), run: ([input]) => deleteItems(input) },
  addTripExpense: { stages: ["active"], args: z.tuple([idSchema, expenseSchema]), run: ([tripId, input]) => addTripExpense(tripId, input) },
  deleteTripExpense: { stages: ["active"], args: z.tuple([idSchema, idSchema]), run: ([tripId, paymentId]) => deleteTripExpense(tripId, paymentId) },
  saveDaySummary: { stages: ["active"], args: z.tuple([saveDaySummarySchema]), run: ([input]) => saveDaySummary(input) },
  changeEntries: { stages: ["active"], args: z.tuple([opsSchema]), run: ([ops]) => changeEntries(ops) },
  undoMovedRest: { stages: ["active"], args: z.tuple([undoMovedRestSchema]), run: ([input]) => undoMovedRest(input) },
  undoTrip: { stages: ["active"], args: z.tuple([z.json()]), run: ([snapshot]) => undoTrip(snapshot) },
};
