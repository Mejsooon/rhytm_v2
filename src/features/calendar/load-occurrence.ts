// Loads a block and builds the occurrence for its ORIGINAL date (from the occurrence key). It runs in the user's
// session, so RLS hides other people's blocks (the result is null then). A failed query gives null too, or throws with
// `strict`, for a caller that would lose something by taking it for a missing block.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { IsoDate } from "@/components/controls/calendar-math";
import type { Database } from "@/types/database";
import {
  expandOccurrences,
  type BlockRow,
  type Occurrence,
} from "./occurrences";

export async function loadOccurrence(
  supabase: SupabaseClient<Database>,
  blockId: string,
  date: IsoDate,
  { strict = false } = {},
): Promise<{ block: BlockRow; occurrence: Occurrence } | null> {
  const { data: block, error: blockError } = await supabase
    .from("blocks")
    .select("*")
    .eq("id", blockId)
    .maybeSingle();
  if (strict && blockError) throw new Error("blocks not read");
  if (!block) return null;

  const { data: exceptions, error: exceptionsError } = await supabase
    .from("block_exceptions")
    .select("*")
    .eq("block_id", blockId)
    .eq("occurrence_date", date);
  if (strict && exceptionsError) throw new Error("block_exceptions not read");
  const exceptionRows = exceptions ?? [];

  // The occurrence may have been moved to another day, so the range covers both days
  const newStart = exceptionRows[0]?.new_start_local;
  const newDay = newStart ? newStart.slice(0, 10) : date;
  const from = newDay < date ? newDay : date;
  const to = newDay > date ? newDay : date;

  const occurrence = expandOccurrences(
    [block],
    exceptionRows,
    from,
    to,
  ).find((o) => o.key === `${blockId}:${date}`);
  if (!occurrence) return null; // the date is outside the series or the occurrence is cancelled

  return { block, occurrence };
}
