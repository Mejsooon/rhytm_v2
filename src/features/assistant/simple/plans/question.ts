import { z } from "zod";

// One question under the answer, with answers to click
export const questionSchema = z.object({
  title: z.string().min(1).max(60).describe("Pytanie, najwyżej 60 znaków"),
  options: z.array(z.string().min(1).max(40)).min(2).max(4).describe("Od 2 do 4 odpowiedzi, każda najwyżej 40 znaków"),
});
export type Question = z.infer<typeof questionSchema>;
