import Link from "next/link";
import { Bell, Calendar, CreditCard, Lock, MessageCircleQuestionMark, Settings, Shield } from "lucide-react";

import { isUnlimited, planLabel, type Plan } from "@/features/plan/limits";
import { cn } from "@/lib/utils";

// short: the end of the title "Ustawienia / ogólne"
export const SETTINGS_TABS = [
  { slug: "ogolne", label: "Ogólne", short: "ogólne", Icon: Settings, description: "Profil, cele, sport oraz wygląd i region aplikacji." },
  { slug: "konto", label: "Konto i bezpieczeństwo", short: "konto", Icon: Shield, description: "E-mail, hasło, zalogowane urządzenia i Twoje dane." },
  { slug: "plan", label: "Plan i płatności", short: "plan", Icon: CreditCard, description: "Twój plan, limity w modułach i faktury." },
  { slug: "powiadomienia", label: "Powiadomienia", short: "powiadomienia", Icon: Bell, description: "Kanały, powiadomienia z modułów i cicha noc." },
  { slug: "kalendarz", label: "Kalendarz", short: "kalendarz", Icon: Calendar, description: "Widok, potwierdzanie bloków i kategorie." },
  { slug: "sejf", label: "Sejf", short: "sejf", Icon: Lock, description: "Blokada, schowek i hasło główne sejfu." },
  { slug: "asystent", label: "Asystent", short: "asystent", Icon: MessageCircleQuestionMark, description: "Dostawca, limity, dane, które asystent może czytać, sposób rozmowy, pamięć i historia rozmów." },
] as const;

export type SettingsTabSlug = (typeof SETTINGS_TABS)[number]["slug"];

// Settings tabs: the active one is underlined; the plan tab has a badge with the plan. assistant: the account has it.
export function SettingsTabs({ active, plan, assistant = false }: { active: SettingsTabSlug; plan?: Plan; assistant?: boolean }) {
  return (
    <nav aria-label="Sekcje ustawień" className="-mt-1 flex gap-0.5 overflow-x-auto border-b border-black/[.07] [scrollbar-width:none]">
      {SETTINGS_TABS.filter(({ slug }) => slug !== "asystent" || assistant || active === "asystent").map(({ slug, label, Icon }) => {
        const isActive = slug === active;
        return (
          <Link
            key={slug}
            href={`/ustawienia/${slug}`}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "relative inline-flex h-11 flex-none items-center gap-2 px-3 font-mono text-[11.5px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase no-underline outline-none after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:scale-x-0 after:bg-[#18181b] after:transition-transform after:duration-250 hover:text-foreground focus-visible:shadow-focus-inset",
              isActive && "text-foreground after:scale-x-100",
            )}
          >
            <Icon aria-hidden="true" className={cn("size-[15px] opacity-70", isActive && "text-[#2f5239] opacity-100")} />
            {label}
            {slug === "plan" && plan && (
              <span
                className={cn(
                  "inline-flex h-[18px] items-center rounded-[4px] bg-black/[.06] px-1.5 text-[11px] tracking-[.06em] text-[#52525b]",
                  isUnlimited(plan) && "bg-[#1d3527] text-[#f6e7a6]",
                )}
              >
                {planLabel[plan]}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
