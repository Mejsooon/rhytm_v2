import { z } from "zod";

export const calendarPatchSchema = z
  .object({
    view: z.enum(["dzien", "tydzien", "miesiac"]),
    blockMin: z.union([z.literal(30), z.literal(45), z.literal(60), z.literal(90)]),
    weekNumbers: z.boolean(),
    showSport: z.boolean(),
    showRenewals: z.boolean(),
    showPages: z.boolean(),
    confirmAsk: z.boolean(),
    eveningSummary: z.boolean(),
    // 19:00–23:00 every 30 min (like the check in the database)
    eveningSummaryMin: z.number().int().min(1140).max(1380).multipleOf(30),
    autoRoutines: z.boolean(),
  })
  .partial();
