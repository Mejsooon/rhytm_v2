import {
  Activity,
  Calendar,
  Lock,
  Sun,
  SquareCheck,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type ModuleKey = "dzis" | "kalendarz" | "sport" | "nawyki" | "subskrypcje" | "hasla";

// Moduły w pasku bocznym (web, CMToday): Dziś…Nawyki i sen na górze z licznikami, Subskrypcje i Hasła pierwsze pod „Moduły”;
// na szynie (NWSidebarCollapsed) Hasła przy modułach stałych, Subskrypcje przed modułami z katalogu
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
  { key: "subskrypcje", label: "Subskrypcje", href: "/subskrypcje", icon: Wallet },
  { key: "hasla", label: "Hasła", href: "/hasla", icon: Lock },
];
