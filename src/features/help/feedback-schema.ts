import { z } from "zod";

export const FEEDBACK_MAX = 4000;

export const feedbackSchema = z.object({
  kind: z.enum(["idea", "bug", "other"]),
  message: z.string().trim().min(1).max(FEEDBACK_MAX),
  contact: z.boolean(),
  // Sent only with a bug report
  context: z
    .object({
      screen: z.string().max(200),
      browser: z.string().max(100),
      version: z.string().max(20),
      code: z.string().max(100),
    })
    .partial()
    .strict(),
});

export type FeedbackInput = z.infer<typeof feedbackSchema>;
