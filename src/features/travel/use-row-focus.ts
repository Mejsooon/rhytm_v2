"use client";

// A deleted row takes the keyboard focus with it. This remembers the neighbours before the deletion, and when the
// button is gone, moves the focus to the same button in the next or previous row, or to the element with the id
// `fallbackId`.
import { useEffect, useRef } from "react";

export function useRowFocus() {
  const waiting = useRef<{ vanishing: Element; neighbors: HTMLElement[]; fallbackId: string } | null>(null);
  useEffect(() => {
    const c = waiting.current;
    if (!c || c.vanishing.isConnected) return;
    waiting.current = null;
    (c.neighbors.find((e) => e.isConnected) ?? document.getElementById(c.fallbackId))?.focus();
  });
  return (vanishing: Element, rowSelector: string, fallbackId: string) => {
    const rows = [...document.querySelectorAll<HTMLElement>(rowSelector)];
    const i = rows.findIndex((e) => e === vanishing);
    waiting.current = { vanishing, neighbors: [...rows.slice(i + 1), ...rows.slice(0, i).reverse()], fallbackId };
  };
}
