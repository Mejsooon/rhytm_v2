import type { Plan } from "@/features/plan/limits";

// Requests per month. assistant_limit in the database holds the same numbers (a test compares them).
export const ASSISTANT_LIMITS = {
  free: { question: 30, deep: 0, plan: 1 },
  pro: { question: 300, deep: 0, plan: 8 },
  ultra: { question: 1000, deep: 100, plan: 30 },
} as const satisfies Record<Plan, Record<"question" | "deep" | "plan", number>>;

// No answer runs longer: the route has a shorter maxDuration. An older pending answer or reservation was abandoned.
export const ABANDONED_AFTER_MS = 3 * 60_000;
