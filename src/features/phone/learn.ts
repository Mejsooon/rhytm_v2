import "server-only";

import { changeCourse, undoCourse } from "@/features/learn/course-actions";
import type { CourseChange } from "@/features/learn/course-model";
import type { ActionResult } from "@/lib/action-result";
import type { Json } from "@/types/database";

export type PhoneCourseResult = ActionResult & { undo?: Json[]; logIds?: string[]; grew?: number };

// The form of the phone changes the details, the number of lessons and the status at once, and the web one by one. All
// of them are saved or none. `seenUpdatedAt`: the version of the course on the screen.
export async function changeCourseAtOnce(id: string, changes: CourseChange[], seenUpdatedAt: string): Promise<PhoneCourseResult> {
  const undo: Json[] = [];
  let seen: string | undefined = seenUpdatedAt;
  const logIds: string[] = [];
  let grew = 0;
  for (const change of changes) {
    const result = await changeCourse(id, change, seen);
    if (!result.ok) {
      await undoCourseAtOnce(undo);
      return { ok: false, message: result.message, limit: result.limit };
    }
    if (result.undo !== undefined) undo.push(result.undo);
    logIds.push(...(result.logIds ?? []));
    grew += result.grew ?? 0;
    seen = result.updatedAt;
  }
  return { ok: true, undo, logIds, grew };
}

// From the last one: each brings back the version that the one before it expects
export async function undoCourseAtOnce(undo: Json[]): Promise<ActionResult> {
  for (const one of undo.toReversed()) {
    const result = await undoCourse(one);
    if (!result.ok) return result;
  }
  return { ok: true };
}
