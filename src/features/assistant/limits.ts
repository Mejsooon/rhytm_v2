import type { Plan } from "@/features/plan/limits";

// Requests per month. assistant_limit in the database holds the same numbers (a test compares them).
export const ASSISTANT_LIMITS = {
  free: { question: 30, plan: 1 },
  pro: { question: 300, plan: 8 },
  ultra: { question: 1000, plan: 30 },
} as const satisfies Record<Plan, Record<"question" | "plan", number>>;

// USD per month that the answers of an account may cost, whatever the number of questions. assistant_cost_limit in the
// database holds the same numbers (a test compares them).
export const COST_LIMITS = { free: 3, pro: 10, ultra: 10 } as const satisfies Record<Plan, number>;

// Which of the two limits of the month is used up
export const limitReached = (plan: Plan, { question, spent }: { question: number; spent: number }): "question" | "cost" | null =>
  question >= ASSISTANT_LIMITS[plan].question ? "question" : spent >= COST_LIMITS[plan] ? "cost" : null;
// "0,42"
export const usdText = (usd: number) => usd.toFixed(2).replace(".", ",");

// No answer runs longer: the route has a shorter maxDuration. An older pending answer or reservation was abandoned.
export const ABANDONED_AFTER_MS = 3 * 60_000;

// Failed answers that the provider still charges for and that are given back, per account in 24 hours. Without this a
// question that always ends badly could be repeated without end.
export const MAX_PAID_REFUNDS = 5;

// USD a month that the preparations of returns may cost, and what one preparation books before its real cost is known.
// reserve_assistant_return in the database holds the same numbers (a test compares them).
export const RETURN_COST_LIMIT = 1;
export const RETURN_BOOKED_USD = 0.1;
