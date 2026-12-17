import type { LimitKind } from "@/features/plan/limits";

export type ActionResult =
  | { ok: true; id?: string }
  | { ok: false; message: string; limit?: LimitKind };
