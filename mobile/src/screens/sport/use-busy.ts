import { useEffect, useState } from "react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { findClash } from "@/features/sport/plan-times";

import { run } from "~/auth/session";
import { type Clock, spanText } from "~/screens/today/words";

type Busy = Parameters<typeof findClash>[0];

// What the calendar has on a day, without the workout being changed. null: not known yet.
export function useBusy(excludeKey: string | null, day: IsoDate): { busy: Busy | null; hasFailed: boolean } {
  const key = `${excludeKey} ${day}`;
  const [answers, setAnswers] = useState<Record<string, Busy | "failed">>({});
  const answer = answers[key];
  useEffect(() => {
    if (answer) return;
    let isLeft = false;
    void run("dayBusy", excludeKey, day).then((reply) => {
      if (!isLeft) setAnswers((all) => ({ ...all, [key]: reply.ok && "result" in reply && reply.result.ok ? reply.result.busy : "failed" }));
    });
    return () => {
      isLeft = true;
    };
  }, [answer, excludeKey, day, key]);
  const hasFailed = answer === "failed";
  return { busy: hasFailed ? [] : (answer ?? null), hasFailed };
}

export function clashText(busy: Busy | null, day: IsoDate, startMin: number, minutes: number, clock: Clock, canSave = true): string | null {
  const clash = busy && findClash(busy, day, startMin, Math.max(1, minutes));
  if (!clash) return null;
  const length = (clash.endMin - clash.startMin + 1440) % 1440;
  return `O tej porze masz już „${clash.title}” (${spanText(clash.startMin, length, clock)}).${canSave ? " Możesz zapisać mimo to." : ""}`;
}
