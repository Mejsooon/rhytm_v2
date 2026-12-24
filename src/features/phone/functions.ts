import "server-only";

import { z } from "zod";

import { changeOccurrence, createBlock } from "@/features/calendar/actions";
import { changeOccurrenceSchema, createBlockSchema, idSchema } from "@/features/calendar/schemas";
import { confirmStart } from "@/features/health/actions";
import { restoreAccount } from "@/features/settings/account-actions";
import { setFirstStepsHidden } from "@/features/today/actions";
import { extendOccurrence, finishBlock, insertFromTemplate, moveOccurrence, restoreOccurrence, undoFinishBlock } from "@/features/today/status-actions";
import { finishBlockSchema, moveOccurrenceSchema, occurrenceKeySchema, restoreSchema, templateSchema, undoFinishSchema } from "@/features/today/status-schemas";
import { payBooking, toggleItem, undoTrip } from "@/features/travel/actions";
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
const newBlockSchema = createBlockSchema.transform((block) => ({ ...block, note: block.note ?? "" }));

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
  undoTrip: { stages: ["active"], args: z.tuple([z.json()]), run: ([snapshot]) => undoTrip(snapshot) },
};
