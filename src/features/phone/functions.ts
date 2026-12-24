import "server-only";

import { z } from "zod";

import { confirmStart } from "@/features/health/actions";
import { restoreAccount } from "@/features/settings/account-actions";
import type { PhoneAccount } from "./check-phone";
import type { AccountStage, PhoneFunctions } from "./contract";
import { changeSchema, saveChange } from "./save-change";

export type PhoneFunction<Args extends unknown[] = unknown[], Result = unknown> = {
  // Account stages in which the function may run
  stages: readonly AccountStage[];
  args: z.ZodType<Args>;
  run(args: Args, account: PhoneAccount): Promise<Result>;
};

type PhoneList = { [Name in keyof PhoneFunctions]: PhoneFunction<Parameters<PhoneFunctions[Name]>, ReturnType<PhoneFunctions[Name]>> };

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
};
