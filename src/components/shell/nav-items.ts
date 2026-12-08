import {
  Activity,
  Calendar,
  LayoutGrid,
  Lock,
  Sun,
  SquareCheck,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type ModuleKey = "dzis" | "kalendarz" | "sport" | "nawyki" | "subskrypcje" | "hasla";
// Dolny pasek telefonu nie ma Haseł ani Subskrypcji: są na ekranie „Więcej” (MNMore)
export type TabKey = Exclude<ModuleKey, "hasla" | "subskrypcje"> | "wiecej";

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

// Pozycje dolnego paska (telefon) — etykiety i ikony z MNTabBar.dc.html.
// alsoActive: inne prefiksy tras, na których zakładka też jest zaznaczona
// (Hasła, Subskrypcje, moduły z katalogu i Ustawienia są na ekranie „Więcej”).
export const TAB_ITEMS: {
  key: TabKey;
  label: string;
  href: string;
  icon: LucideIcon;
  alsoActive?: string[];
}[] = [
  { key: "dzis", label: "Dziś", href: "/dzis", icon: Sun },
  { key: "kalendarz", label: "Kalendarz", href: "/kalendarz", icon: Calendar },
  { key: "sport", label: "Sport", href: "/sport", icon: Activity },
  { key: "nawyki", label: "Nawyki", href: "/nawyki", icon: SquareCheck },
  {
    key: "wiecej",
    label: "Więcej",
    href: "/wiecej",
    icon: LayoutGrid,
    alsoActive: ["/hasla", "/subskrypcje", "/strony", "/ustawienia"],
  },
];
