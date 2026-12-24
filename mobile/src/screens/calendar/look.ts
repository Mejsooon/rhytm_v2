// Colors of the entries, mixed from the color of a category
import type { IsoDate } from "@/components/controls/calendar-math";
import { WEEKDAYS_SHORT } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { dm } from "@/features/travel/model";

import { type Clock, clockText, joined, spanText, weekdayLower, weekdayName } from "~/screens/today/words";

import { type Info, isDone, type Item, type ItemStatus } from "./model";

export const WHITE = 255;
export const BLACK = 0;
// `part` of the color, the rest white or black
export function mix(color: string, base: number, part: number): string {
  const channels = [1, 3, 5].map((i) => Math.round(parseInt(color.slice(i, i + 2), 16) * part + base * (1 - part)));
  return `rgb(${channels.join(",")})`;
}

export const isCrossed = ({ status }: Pick<Item, "status">) => status === "missed" || status === "skipped";

export function backgroundOf(item: Pick<Item, "status" | "color">): string {
  if (isCrossed(item)) return "#ffffff";
  return mix(item.color, WHITE, isDone(item) ? 0.2 : item.status === "running" ? 0.34 : 0.36);
}

const INFO_COLORS: Record<Info["source"]["kind"], [background: string, text: string]> = {
  trip: ["#2a6b78", "#ffffff"],
  due: ["#dceaed", "#1f5560"],
  term: ["#f3e9cc", "#66500d"],
  page: ["#e1e8f2", "#344a6b"],
  renewal: ["#e6e6e5", "#3f3f46"],
};
export const infoColors = (info: Info) => INFO_COLORS[info.source.kind];

export const STATUS_TEXT: Record<ItemStatus, string> = {
  done: "zrobione",
  partial: "częściowo",
  missed: "niezrobione",
  pending: "do potwierdzenia",
  running: "trwa",
  planned: "zaplanowane",
  trip: "wyjazd",
  skipped: "pominięty",
};

export const timesOf = (item: Item, clock: Clock) => (item.source.kind === "trip" ? item.source.event.time : spanText(item.startMin, item.durationMin, clock));
export const labelOf = (item: Item, clock: Clock) => joined(item.title, `${weekdayLower(item.day)} ${timesOf(item, clock)}`, STATUS_TEXT[item.status]);

// "07", or "7 AM"
export const hourText = (hour: number, clock: Clock) => (clock === "24" ? String(hour % 24).padStart(2, "0") : clockText(hour * 60, clock).replace(":00", ""));

// "Dziś", "Jutro", "Czwartek"
export function dayTitle(day: IsoDate, today: IsoDate): string {
  if (day === today) return "Dziś";
  return day === addDays(today, 1) ? "Jutro" : weekdayName(day);
}
export const letters = (day: IsoDate) => WEEKDAYS_SHORT[weekdayOf(day)];
export const longDay = (day: IsoDate) => `${weekdayLower(day)} ${dm(day)}`;

const MONTHS = ["Styczeń", "Luty", "Marzec", "Kwiecień", "Maj", "Czerwiec", "Lipiec", "Sierpień", "Wrzesień", "Październik", "Listopad", "Grudzień"];
export const monthName = (day: IsoDate) => MONTHS[Number(day.slice(5, 7)) - 1];
