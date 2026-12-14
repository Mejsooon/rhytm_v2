"use client";

// Usuwany wiersz zabiera ze sobą fokus z klawiatury. Zapamiętuje sąsiadów przed usunięciem, a gdy przycisk zniknie,
// przenosi fokus na taki sam przycisk w następnym albo poprzednim wierszu, a bez sąsiada na element o id `zapas`.
import { useEffect, useRef } from "react";

export function useRowFocus() {
  const czeka = useRef<{ znika: Element; sasiedzi: HTMLElement[]; zapas: string } | null>(null);
  useEffect(() => {
    const c = czeka.current;
    if (!c || c.znika.isConnected) return;
    czeka.current = null;
    (c.sasiedzi.find((e) => e.isConnected) ?? document.getElementById(c.zapas))?.focus();
  });
  return (znika: Element, wiersze: string, zapas: string) => {
    const w = [...document.querySelectorAll<HTMLElement>(wiersze)];
    const i = w.findIndex((e) => e === znika);
    czeka.current = { znika, sasiedzi: [...w.slice(i + 1), ...w.slice(0, i).reverse()], zapas };
  };
}
