import { useSyncExternalStore } from "react";

import { currentAccount, onAccount } from "~/auth/session";
import { storage } from "~/auth/storage";

// What the calendar opens on. Kept on this phone only: the web has views of its own.
export const CALENDAR_VIEWS = [
  { value: "day", label: "Dzień" },
  { value: "three", label: "3 dni" },
  { value: "month", label: "Miesiąc" },
  { value: "list", label: "Lista" },
] as const;
export type CalendarView = (typeof CALENDAR_VIEWS)[number]["value"];

const FILE = "calendar-view";
let view: CalendarView = "day";
const listeners = new Set<() => void>();
const show = (next: CalendarView) => {
  view = next;
  listeners.forEach((listener) => listener());
};

const readStartView = () =>
  storage
    .getItem(FILE)
    .then((saved) => {
      const known = CALENDAR_VIEWS.find(({ value }) => value === saved);
      if (known) show(known.value);
    })
    .catch(() => {});

export function setStartView(next: CalendarView) {
  show(next);
  void storage.setItem(FILE, next).catch(() => {});
}

// The next account on this phone starts from the usual one
export const watchStartView = () => {
  void readStartView();
  return onAccount(() => {
    if (currentAccount().status !== "out" || view === "day") return;
    show("day");
    void storage.removeItem(FILE).catch(() => {});
  });
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const current = () => view;
export const useStartView = () => useSyncExternalStore(subscribe, current, current);
