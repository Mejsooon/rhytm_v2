// A step is done by the user's manual choice, and without one by what the data shows. The keys are stored in
// profiles.first_steps.
export const FIRST_STEP_KEYS = ["blok", "nawyk", "sen", "trening", "push"] as const;

export type FirstStepKey = (typeof FIRST_STEP_KEYS)[number];
// Only the steps on the list: what was created in onboarding has no entry
export type FirstStepsState = Partial<Record<FirstStepKey, boolean>>;

// `marks` is profiles.first_steps: manual checks by key and `pomin` from onboarding
export function firstStepsDone(marks: unknown, fromData: Record<FirstStepKey, boolean>): FirstStepsState {
  const manual = (marks ?? {}) as Record<string, unknown>;
  const skipped = Array.isArray(manual.pomin) ? manual.pomin : [];
  const result: FirstStepsState = {};
  for (const k of FIRST_STEP_KEYS) {
    if (skipped.includes(k)) continue;
    result[k] = typeof manual[k] === "boolean" ? manual[k] : fromData[k];
  }
  // Sleep was added later: an account that had all the previous steps does not get the list back
  if (skipped.length === 0 && result.blok && result.nawyk && result.trening && result.push) result.sen = true;
  return result;
}
