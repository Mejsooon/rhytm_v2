import { useEffect, useState } from "react";

import type { BusySlot } from "@/features/learn/course-model";

import { run } from "~/auth/session";

// What stands in the calendar in the next days, without the fixed blocks of this course or project. null: not known
// yet. `version`: asked again when it changes.
export function useBusy(name: "studyBusy" | "projectBusy", id: string | null, isWanted: boolean, version?: unknown): { busy: BusySlot[] | null; hasFailed: boolean } {
  const [answer, setAnswer] = useState<BusySlot[] | "failed" | null>(null);
  useEffect(() => {
    if (!isWanted) return;
    let isLeft = false;
    void run(name, id).then((reply) => {
      if (!isLeft) setAnswer(reply.ok && "result" in reply && reply.result.ok ? reply.result.busy : "failed");
    });
    return () => {
      isLeft = true;
    };
  }, [name, id, isWanted, version]);
  return { busy: answer === "failed" ? [] : answer, hasFailed: answer === "failed" };
}
