import Link from "next/link";
import { Bell, Calendar, CreditCard, Lock, Shield, SlidersHorizontal } from "lucide-react";

import { StatusBadge } from "@/components/controls";
import { cn } from "@/lib/utils";

export const SETTINGS_TABS: readonly {
  slug: "ogolne" | "konto" | "plan" | "sejf" | "powiadomienia" | "kalendarz";
  // Grupa tylko w indeksie telefonu (CMSettings); poziome zakładki weba (NWSettings) grup nie mają
  group: "Konto" | "Moduły";
  label: string;
  description: string;
  // Opis dla konta Pro (tylko Plan i płatności)
  descriptionPro?: string;
  // Opis pod nazwą w indeksie ustawień na telefonie (CMSettings, `.hint`)
  phoneHint: string;
}[] = [
  {
    slug: "ogolne",
    group: "Konto",
    label: "Ogólne",
    description: "Profil, cele oraz wygląd i region aplikacji.",
    phoneHint: "Profil, cele, kosz",
  },
  {
    slug: "konto",
    group: "Konto",
    label: "Konto i bezpieczeństwo",
    description: "E-mail, hasło, zalogowane urządzenia i Twoje dane.",
    phoneHint: "Hasło, sesje, eksport, usunięcie konta",
  },
  {
    slug: "plan",
    group: "Konto",
    label: "Plan i płatności",
    description: "Twój plan, wykorzystanie limitów i faktury.",
    descriptionPro: "Twój plan, metoda płatności i faktury.",
    phoneHint: "Free i Pro, limity",
  },
  {
    slug: "powiadomienia",
    group: "Konto",
    label: "Powiadomienia",
    description: "Co, kiedy i na którym urządzeniu ma Ci przypominać.",
    phoneHint: "Push, cicha noc, urządzenia",
  },
  {
    slug: "kalendarz",
    group: "Moduły",
    label: "Kalendarz",
    description: "Domyślny widok, siatka godzin i kategorie bloków.",
    phoneHint: "Widok, godziny i kategorie",
  },
  {
    slug: "sejf",
    group: "Moduły",
    label: "Sejf",
    description: "Blokada, hasło główne i odzyskiwanie dostępu do modułu Hasła.",
    phoneHint: "Hasło główne do modułu Hasła",
  },
];

export type SettingsTabSlug = (typeof SETTINGS_TABS)[number]["slug"];

// Ikony zakładek z NWSettings (.st-tabs a svg: 15 px, szara; aktywna ciemna)
const IKONY = {
  ogolne: SlidersHorizontal,
  konto: Shield,
  plan: CreditCard,
  powiadomienia: Bell,
  kalendarz: Calendar,
  sejf: Lock,
};

// Zakładki ustawień (NWSettings .st-tabs): poziomo nad treścią, aktywna z kreską 2 px. Na telefonie ukryte —
// zakładki są wierszami indeksu /ustawienia (MSettingsIndex), a każda zakładka to podstrona z przyciskiem „Wstecz”
export function SettingsTabs({ active, plan }: { active: SettingsTabSlug; plan?: "free" | "pro" }) {
  return (
    <nav
      aria-label="Sekcje ustawień"
      className="flex flex-wrap gap-[22px] border-b border-black/[.08] max-[799px]:hidden"
    >
      {SETTINGS_TABS.map((tab) => {
        const aktywna = tab.slug === active;
        const Ikona = IKONY[tab.slug];
        return (
          <Link
            key={tab.slug}
            href={`/ustawienia/${tab.slug}`}
            aria-current={aktywna ? "page" : undefined}
            className={cn(
              "relative inline-flex h-10 items-center gap-[7px] px-0.5 text-sm font-medium whitespace-nowrap no-underline",
              aktywna
                ? "text-foreground after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-[2px] after:bg-foreground"
                : "text-[#52525b] hover:text-foreground",
            )}
          >
            <Ikona size={15} aria-hidden="true" className={aktywna ? undefined : "text-[#a1a1aa]"} />
            {tab.label}
            {tab.slug === "plan" && plan && (
              <StatusBadge tone="gray">{plan === "pro" ? "Pro" : "Free"}</StatusBadge>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
