import {
  Activity,
  Apple,
  Calendar,
  Folder,
  GraduationCap,
  Lock,
  MessageCircle,
  Plane,
  Sun,
  SquareCheck,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type ModuleKey = "dzis" | "kalendarz" | "sport" | "nawyki" | "pieniadze" | "hasla" | "nauka" | "projekty" | "podroze" | "odzywianie";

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
  { key: "podroze", label: "Podróże", href: "/podroze", icon: Plane },
  { key: "odzywianie", label: "Odżywianie", href: "/odzywianie", icon: Apple },
];

// Outside NAV_MODULES, because only some accounts have the assistant
export const CHAT_ITEM = { key: "rozmowy", label: "Rozmowy", href: "/rozmowy", icon: MessageCircle };
