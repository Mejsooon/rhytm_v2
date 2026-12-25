// Apart from status-model.ts, whose types lead to server code: the phone app imports this file
export type MissReason = "no_time" | "tired" | "unexpected" | "forgot";

export const MISS_REASONS: Record<MissReason, string> = {
  no_time: "Brak czasu",
  tired: "Zmęczenie",
  unexpected: "Coś wypadło",
  forgot: "Wyleciało z głowy",
};
