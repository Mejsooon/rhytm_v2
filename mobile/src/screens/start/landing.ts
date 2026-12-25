import { DAY_TO, QUARTER } from "@/features/onboarding/model";

export const NOWHERE = -1;

// The quarter where a block held `grab` minutes from its start would begin. Nowhere: late in the evening it no longer
// fits before the end of the axis.
export function landing(minute: number, grab: number, length: number, min: number): number {
  "worklet";
  const last = DAY_TO - length;
  if (min > last) return NOWHERE;
  return Math.max(min, Math.min(last, Math.round((minute - grab) / QUARTER) * QUARTER));
}
