import * as React from "react";
import Link from "next/link";

import { AskSwitch } from "@/features/assistant/ask/ask-switch";
import { NotificationBell } from "@/features/notifications/inbox";
import { APP_NAME } from "@/lib/brand";
import { HeaderSidebarToggle } from "./header-tools";

export function ModuleHeader({
  title,
  webParent,
  webParentHref,
  webMeta,
  webBefore,
  webAction,
  ask,
}: {
  title: string;
  webParent?: string;
  webParentHref?: string;
  webMeta?: React.ReactNode;
  webBefore?: React.ReactNode;
  webAction?: React.ReactNode;
  // The "Zapytaj" switch, first on the right; nothing on accounts without the assistant
  ask?: boolean;
}) {
  return (
    <header data-ask-keep="" className="flex min-h-14 items-center justify-between gap-3 border-b border-border bg-white px-8 py-2">
      {/* A long title ends with an ellipsis, so the buttons on the right stay in one row */}
      <div className="flex min-w-0 items-center gap-2.5 whitespace-nowrap">
        <nav aria-label="Okruszki" className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
          <HeaderSidebarToggle />
          <Link
            href="/dzis"
            className="rounded-sm text-muted-foreground no-underline outline-none hover:text-foreground focus-visible:shadow-focus"
          >
            {APP_NAME}
          </Link>
          <span aria-hidden="true">/</span>
          {webParent && (
            <>
              {webParentHref ? (
                <Link href={webParentHref} className="rounded-sm text-muted-foreground no-underline outline-none hover:text-foreground focus-visible:shadow-focus">
                  {webParent}
                </Link>
              ) : (
                <span>{webParent}</span>
              )}
              <span aria-hidden="true">/</span>
            </>
          )}
          <h1 title={title} className="m-0 truncate text-sm font-medium text-foreground">{title}</h1>
        </nav>
        {webMeta}
      </div>
      <div className="flex flex-none items-center gap-2">
        {ask && <AskSwitch />}
        {webBefore}
        <NotificationBell />
        {webAction}
      </div>
    </header>
  );
}
