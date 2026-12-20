import type { Plan } from "@/features/plan/limits";

// Requests per month; deep = answers of the stronger model. assistant_limit in the database holds the same numbers (a test compares them).
export const ASSISTANT_LIMITS = {
  free: { question: 30, deep: 0, plan: 1 },
  pro: { question: 300, deep: 30, plan: 8 },
  ultra: { question: 1000, deep: 100, plan: 30 },
} as const satisfies Record<Plan, Record<"question" | "deep" | "plan", number>>;

// No answer runs longer: the route has a shorter maxDuration. An older pending answer or reservation was abandoned.
export const ABANDONED_AFTER_MS = 3 * 60_000;

// Failed answers that the provider still charges for and that are given back, per account in 24 hours. Without this a
// question that always ends badly could be repeated without end.
export const MAX_PAID_REFUNDS = { question: 5, deep: 2 };
