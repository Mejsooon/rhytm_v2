import { Activity, Apple, Calendar, Folder, GraduationCap, ListChecks, Moon, Plane, Wallet, type LucideIcon } from "lucide-react";

import type { SourceKey } from "./sources";

export const SOURCE_ICONS: Record<SourceKey, LucideIcon> = {
  calendar: Calendar,
  projects: Folder,
  sport: Activity,
  sleep: Moon,
  habits: ListChecks,
  money: Wallet,
  learn: GraduationCap,
  travel: Plane,
  food: Apple,
};
