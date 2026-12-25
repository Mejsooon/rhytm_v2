import { plPlural } from "@/features/sport/model";

export const waitText = (ms: number) => {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  return minutes === 1 ? "minutę" : plPlural(minutes, "minutę", "minuty", "minut");
};
