// What the card of a meal plan shows, for the web and the phone
import type { IsoDate } from "@/components/controls/calendar-math";
import { daysBetween } from "@/features/projects/model";
import { plPlural } from "@/features/sport/model";
import { weekStart } from "@/features/today/model";
import type { MenuCard, MenuPicks } from "./menu";

const portion = (qty: number) => (qty === 1 ? "" : ` ×${String(qty).replace(".", ",")}`);
export const MENU_NOTE = "Zamiana dotyczy kolacji. Nowe potrawy trafią do Przepisów, a lista zakupów ułoży się sama.";

export function viewMenu({ days, unchecked, uncounted, guessed, newProducts }: MenuCard, picks: MenuPicks, isDraft: boolean) {
  const count = days.length - picks.off.length;
  const shown = days.map((day, i) => {
    const variant = day.variants[picks.swaps[i] ?? 0];
    const isOn = !picks.off.includes(i);
    return {
      ...day,
      i,
      isOn,
      ...variant,
      detail: `${variant.dishes.map(([dish, qty]) => `${dish}${portion(qty)}`).join(", ")}${day.fixed.length > 0 ? ` · już w planie: ${day.fixed.join(", ")}` : ""}`,
      percent: isOn ? `${Math.round((variant.kcal / day.need) * 100)}%` : "—",
    };
  });
  const warnings = [
    ...(uncounted.length > 0 ? [{ isBad: true, text: `Niepoliczone, bo brak wartości: ${uncounted.join(", ")}.` }] : []),
    ...(isDraft && guessed.length > 0 ? [{ isBad: false, text: `Policzone jako podobne: ${guessed.join(", ")}.` }] : []),
    ...(isDraft && newProducts.length > 0 ? [{ isBad: false, text: `Nowe w Twojej bazie produktów: ${newProducts.join(", ")}. Wartości są przybliżone, poprawisz je w Przepisach.` }] : []),
    ...(unchecked.length > 0 ? [{ isBad: true, text: `Tego aplikacja nie umie sprawdzić, więc obejrzyj skład: ${unchecked.join(", ")}.` }] : []),
  ];
  return { count, added: plPlural(count, "dzień", "dni", "dni"), shown, highest: Math.max(...shown.map((d) => Math.max(d.kcal, d.need))), warnings, first: shown.find((d) => d.isOn)?.date ?? days[0].date };
}

// The page of the week of the first day
export function menuLink(first: IsoDate, clock: { today: IsoDate; weekStart: "mon" | "sun" }): { href: string; label: string } {
  const week = daysBetween(weekStart(clock.today, clock.weekStart), weekStart(first, clock.weekStart)) / 7;
  return { href: week > 0 ? `/odzywianie/plan?tydzien=${week}` : "/odzywianie/plan", label: "Pokaż w Odżywianiu" };
}
