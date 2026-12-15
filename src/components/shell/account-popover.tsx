"use client";

import * as React from "react";
import { ChevronsUpDown, LogOut, UserRound } from "lucide-react";
import Link from "next/link";

import {
  ActionPopover,
  Avatar,
  MENU_ITEM,
  MENU_ITEM_DANGER,
  MENU_LABEL,
  MENU_SEPARATOR,
} from "@/components/controls";
import { SignOutForm } from "@/features/auth/sign-out-form";
import { cn } from "@/lib/utils";

export type SidebarUser = {
  displayName: string;
  email: string;
  avatarUrl: string | null;
};

// Wiersz konta .sb-u na dole sidebara (CMToday.dc.html: awatar 30 px, imię, plan) + dymek konta nad nim.
// Ustawienia mają własną pozycję w sidebarze, więc w dymku są „Konto” (→ /ustawienia/konto) i „Wyloguj się”.
// `compact` — schowany pasek (S2SidebarCollapsed): sam awatar 28 px w przycisku 36 px, dymek nad nim
export function AccountPopover({
  user,
  plan,
  compact = false,
}: {
  user: SidebarUser;
  plan?: "free" | "pro";
  compact?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  // Inicjał: pierwsza litera nazwy, wielka (Array.from — bezpieczne dla znaków poza BMP)
  const inicjal = (
    Array.from(user.displayName.trim())[0] ?? "?"
  ).toLocaleUpperCase("pl");
  const awatar = user.avatarUrl ? (
    // Zdjęcie w kółku jak .avatar (30 px, wewnętrzna ramka)
    <span className="inline-flex size-[30px] flex-none overflow-hidden rounded-full bg-muted shadow-[inset_0_0_0_1px_var(--border)]">
      {/* eslint-disable-next-line @next/next/no-img-element -- mały awatar z zewnętrznego URL */}
      <img src={user.avatarUrl} alt="" className="size-full object-cover" />
    </span>
  ) : (
    <Avatar initials={inicjal} className="size-[30px] text-xs" />
  );

  return (
    <ActionPopover
      open={open}
      onOpenChange={setOpen}
      side="top"
      // Pełna szerokość stopki sidebara (240 − 2 × 8 px)
      width={224}
      className="p-1"
      trigger={
        compact ? (
          <button
            type="button"
            aria-haspopup="dialog"
            aria-label={`Konto ${user.displayName}`}
            className="mt-1.5 grid size-9 cursor-pointer place-items-center rounded-[8px] border-0 bg-transparent p-0 outline-none hover:bg-black/[.04] focus-visible:shadow-focus"
          >
            {awatar}
          </button>
        ) : (
          <button
            type="button"
            aria-haspopup="dialog"
            className={cn(
              "mt-2 flex w-full cursor-pointer items-center gap-2.5 rounded-none border-0 border-t border-[#f0f0f2] p-2 text-left text-sm text-foreground outline-none hover:bg-black/[.04] focus-visible:shadow-focus",
              open ? "bg-black/5 hover:bg-black/5" : "bg-transparent",
            )}
          >
            {awatar}
            <span className="flex min-w-0 flex-1 flex-col leading-[1.3]">
              <span className="truncate font-medium">{user.displayName}</span>
              {plan && (
                <span className="text-xs text-[#52525b]">{plan === "pro" ? "Plan Pro" : "Plan Free"}</span>
              )}
            </span>
            <ChevronsUpDown size={16} aria-hidden="true" className="flex-none text-muted-foreground" />
          </button>
        )
      }
    >
      {/* Treść jak menu „Konto” w CSidebar: .mi-lbl z nazwą i e-mailem, .mi-sep, „Wyloguj się” (.mi.bad) */}
      <div className="flex flex-col">
        <div className={cn(MENU_LABEL, "px-2 pt-2 pb-1.5")}>
          <div className="text-sm font-medium text-foreground">{user.displayName}</div>
          <div className="truncate font-normal">{user.email}</div>
        </div>
        <div className={MENU_SEPARATOR} />
        {/* „Konto” (.mi): ikona w kolorze muted + tekst, prowadzi do zakładki „Konto i bezpieczeństwo” */}
        <Link
          href="/ustawienia/konto"
          onClick={() => setOpen(false)}
          className={MENU_ITEM}
        >
          <UserRound size={16} aria-hidden="true" className="text-muted-foreground" />
          Konto
        </Link>
        <SignOutForm>
          <button type="submit" className={cn(MENU_ITEM, MENU_ITEM_DANGER)}>
            <LogOut size={16} aria-hidden="true" />
            Wyloguj się
          </button>
        </SignOutForm>
      </div>
    </ActionPopover>
  );
}
