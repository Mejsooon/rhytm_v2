import * as React from "react";

import { cn } from "@/lib/utils";

export function EmptyState({
  icon,
  title,
  description,
  children,
  className,
  iconClassName,
  titleAs: TitleTag = "p",
  titleId,
  titleClassName,
  descriptionClassName,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  children?: React.ReactNode;
  className?: string;
  iconClassName?: string;
  titleAs?: "p" | "h1" | "h2";
  titleId?: string;
  titleClassName?: string;
  descriptionClassName?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-2 px-6 py-8 text-center",
        className,
      )}
    >
      {icon ? (
        <div
          className={cn(
            "grid size-10 place-items-center rounded-md border border-border bg-white text-muted-foreground shadow-xs",
            iconClassName,
          )}
        >
          {icon}
        </div>
      ) : null}
      <TitleTag
        id={titleId}
        className={cn(
          "m-0 text-base font-semibold leading-[1.3] text-foreground",
          titleClassName,
        )}
      >
        {title}
      </TitleTag>
      {description ? (
        <p className={cn("m-0 text-sm text-muted-foreground", descriptionClassName)}>
          {description}
        </p>
      ) : null}
      {children}
    </div>
  );
}
