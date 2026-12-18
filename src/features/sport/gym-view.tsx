"use client";

import { useState } from "react";

import { GymLog } from "./gym-log";
import { GymSummary } from "./gym-summary";
import type { WorkoutData } from "./load-sport";

// initial: the schedule from the address (quick add with a time) when the opened plan has another one; only saving
// changes the plan
export function GymView({ data, initial = null }: { data: WorkoutData; initial?: { date: string; start: string } | null }) {
  // The log stays open until it says it is done: the workout may already be saved while the dialog still has an error
  // to retry
  const [logOpen, setLogOpen] = useState(!data.session.completed);
  // Next keeps the screen in memory, so after a cancellation the planned workout opens from scratch next time
  const [attempt, setAttempt] = useState(0);
  return data.session.completed && !logOpen ? (
    <GymSummary data={data} onEdit={() => setLogOpen(true)} />
  ) : (
    <GymLog
      key={`${attempt}|${initial?.date}|${initial?.start}`}
      data={data}
      initial={data.session.completed ? null : initial}
      onDone={() => setLogOpen(false)}
      onCancelled={() => setAttempt(attempt + 1)}
    />
  );
}
