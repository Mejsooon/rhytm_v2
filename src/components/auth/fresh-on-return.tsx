"use client";

import { Fragment, useLayoutEffect, useState, type ReactNode } from "react";

// Next keeps a route you left in <Activity> together with its state. Without a fresh start, signing out would leave
// "signed in" with the previous person's password, and a reset would show the old address. `visit` grows on every exit.
export function FreshOnReturn({ children }: { children: (visit: number) => ReactNode }) {
  const [visit, setVisit] = useState(0);
  useLayoutEffect(() => () => setVisit((n) => n + 1), []);
  return <Fragment key={visit}>{children(visit)}</Fragment>;
}
