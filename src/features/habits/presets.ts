import type { HabitColorKey, HabitIconKey } from "./model";

export type HabitPreset = {
  name: string;
  icon: HabitIconKey;
  color: HabitColorKey;
  goal?: { qty: number; unit: string };
  countsReading?: boolean;
  remindAt?: string;
};

// A reading habit: this preset and the button in Learn (`/nawyki?nowy=czytanie`)
export const READING: HabitPreset = {
  name: "Czytanie 20 min",
  icon: "book",
  color: "szalwia",
  goal: { qty: 20, unit: "min" },
  countsReading: true,
  remindAt: "21:30",
};
export const PRESETS: HabitPreset[] = [
  { name: "Woda 2 l", icon: "water", color: "lupek" },
  READING,
  { name: "Rozciąganie", icon: "act", color: "oliwka" },
  { name: "Bez telefonu po 23:00", icon: "phone", color: "grafit" },
  { name: "Medytacja 10 min", icon: "leaf", color: "szalwia" },
];
