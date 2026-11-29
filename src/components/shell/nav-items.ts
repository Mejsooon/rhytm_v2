import {
  Activity,
  Calendar,
  Lock,
  Sun,
  SquareCheck,
  Table,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type ModuleKey = "dzis" | "kalendarz" | "sport" | "nawyki" | "subskrypcje" | "hasla";
// Dolny pasek telefonu nie ma Haseł: moduł jest na górze listy stron (MPages)
export type TabKey = Exclude<ModuleKey, "hasla" | "subskrypcje"> | "strony";

// Moduły w sidebarze (web) — ikony i etykiety z Sidebar.dc.html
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
  // Moduły (S2Sidebar.dc.html): po „Nawykach i śnie” Subskrypcje, potem Hasła
  { key: "subskrypcje", label: "Subskrypcje", href: "/subskrypcje", icon: Wallet },
  { key: "hasla", label: "Hasła", href: "/hasla", icon: Lock },
];

// Pozycje dolnego paska (telefon) — etykiety i ikony z CMTabBar.dc.html.
// alsoActive: inne prefiksy tras, na których zakładka też jest zaznaczona
// (Hasła i Subskrypcje nie mają zakładki — leżą na liście stron, więc ich adresy zaznaczają „Strony”).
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
  { key: "strony", label: "Strony", href: "/strony", icon: Table, alsoActive: ["/hasla", "/subskrypcje"] },
];
