import { useEffect, useState } from "react";

import type { BusySlot } from "@/features/learn/course-model";

import { run } from "~/auth/session";

// What stands in the calendar in the next days, without the blocks of this course. null: not known yet.
export function useStudyBusy(courseId: string | null, isWanted: boolean): { busy: BusySlot[] | null; hasFailed: boolean } {
  const [answer, setAnswer] = useState<BusySlot[] | "failed" | null>(null);
  const isAsking = isWanted && answer === null;
  useEffect(() => {
    if (!isAsking) return;
    let isLeft = false;
    void run("studyBusy", courseId).then((reply) => {
      if (!isLeft) setAnswer(reply.ok && "result" in reply && reply.result.ok ? reply.result.busy : "failed");
    });
    return () => {
      isLeft = true;
    };
  }, [courseId, isAsking]);
  return { busy: answer === "failed" ? [] : answer, hasFailed: answer === "failed" };
}
