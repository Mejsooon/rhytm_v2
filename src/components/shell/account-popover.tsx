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
import { planLabel, type Plan } from "@/features/plan/limits";
import { SignOutForm } from "@/features/auth/sign-out-form";
import { cn } from "@/lib/utils";

export type SidebarUser = {
  displayName: string;
  email: string;
  avatarUrl: string | null;
};

export function AccountPopover({
  user,
  plan,
  compact = false,
}: {
  user: SidebarUser;
  plan?: Plan;
  compact?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  // Array.from is safe for characters outside the BMP
  const initial = (
    Array.from(user.displayName.trim())[0] ?? "?"
  ).toLocaleUpperCase("pl");
  const avatar = user.avatarUrl ? (
    <span className="inline-flex size-[30px] flex-none overflow-hidden rounded-full bg-muted shadow-[inset_0_0_0_1px_var(--border)]">
      {/* eslint-disable-next-line @next/next/no-img-element -- a small avatar from an external URL */}
      <img src={user.avatarUrl} alt="" className="size-full object-cover" />
    </span>
  ) : (
    <Avatar initials={initial} className="size-[30px] text-xs" />
  );

  return (
    <ActionPopover
      open={open}
      onOpenChange={setOpen}
      side="top"
      width={224}
      ariaLabel={`Konto ${user.displayName}`}
      className="p-1"
      trigger={
        compact ? (
          <button
            type="button"
            aria-haspopup="dialog"
            aria-label={`Konto ${user.displayName}`}
            className="mt-1.5 grid size-9 cursor-pointer place-items-center rounded-[8px] border-0 bg-transparent p-0 outline-none hover:bg-black/[.04] focus-visible:shadow-focus"
          >
            {avatar}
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
            {avatar}
            <span className="flex min-w-0 flex-1 flex-col leading-[1.3]">
              <span className="truncate font-medium">{user.displayName}</span>
              {plan && (
                <span className="text-xs text-[#52525b]">Plan {planLabel[plan]}</span>
              )}
            </span>
            <ChevronsUpDown size={16} aria-hidden="true" className="flex-none text-muted-foreground" />
          </button>
        )
      }
    >
      <div className="flex flex-col">
        <div className={cn(MENU_LABEL, "px-2 pt-2 pb-1.5")}>
          <div className="text-sm font-medium text-foreground">{user.displayName}</div>
          <div className="truncate font-normal">{user.email}</div>
        </div>
        <div className={MENU_SEPARATOR} />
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
