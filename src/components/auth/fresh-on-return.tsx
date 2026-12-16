"use client";

import { Fragment, useLayoutEffect, useState, type ReactNode } from "react";

// Next trzyma opuszczoną trasę w <Activity> razem ze stanem. Formularz konta ma po powrocie zacząć od nowa: inaczej po
// wylogowaniu zostałoby „zalogowano” z hasłem poprzedniej osoby, a po resecie ekran z dawnym adresem.
// `visit` rośnie przy każdym wyjściu.
export function FreshOnReturn({ children }: { children: (visit: number) => ReactNode }) {
  const [wizyta, setWizyta] = useState(0);
  useLayoutEffect(() => () => setWizyta((n) => n + 1), []);
  return <Fragment key={wizyta}>{children(wizyta)}</Fragment>;
}
