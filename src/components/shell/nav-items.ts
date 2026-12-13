import {
  Activity,
  Calendar,
  Folder,
  GraduationCap,
  Lock,
  Sun,
  SquareCheck,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type ModuleKey = "dzis" | "kalendarz" | "sport" | "nawyki" | "pieniadze" | "hasla" | "nauka" | "projekty";

// Moduły w pasku bocznym (web, CMToday): Dziś…Nawyki i sen na górze z licznikami, Pieniądze, Hasła, Nauka i Projekty pierwsze pod „Moduły”;
// na szynie (NWSidebarCollapsed) Hasła, Nauka i Projekty przy modułach stałych, Pieniądze przed modułami z katalogu
export const NAV_MODULES: {
  key: ModuleKey;
  label: string;
  href: string;
  icon: LucideIcon;
}[] = [
  { key: "dzis", label: "Dziś", href: "/dzis", icon: Sun },
  { key: "kalendarz", label: "Kalendarz", href: "/kalendarz", icon: Calendar },
  { key: "sport", label: "Sport", href: "/sport", icon: Activity },
  { key: "nawyki", label: "Nawyki i sen", href: "/nawyki", icon: SquareCheck },
  { key: "pieniadze", label: "Pieniądze", href: "/pieniadze", icon: Wallet },
  { key: "hasla", label: "Hasła", href: "/hasla", icon: Lock },
  { key: "nauka", label: "Nauka", href: "/nauka", icon: GraduationCap },
  { key: "projekty", label: "Projekty", href: "/projekty", icon: Folder },
];
