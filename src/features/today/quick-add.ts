// Parser of the quick add dialog: reads the type, day, times and distance from one sentence. Dates are 'YYYY-MM-DD',
// times are minutes from midnight.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import type { ActivityKind } from "@/features/sport/activities";
import { parseQuickRun } from "./model";

export type QuickAdd = {
  type: "run" | "gym" | "other" | "sleep" | "habit" | "block";
  date: IsoDate;
  // null = no time in the text
  startMin: number | null;
  endMin: number | null;
  distanceKm: number | null;
  runKind: ReturnType<typeof parseQuickRun>["kind"];
  template: { id: string; name: string } | null;
  activity: ActivityKind | null;
  // Name of the block or habit: the text without control words, days and times
  title: string;
};

const WEEKDAYS: [string, number][] = [
  ["pn", 1],
  ["wt", 2],
  ["śr", 3],
  ["czw", 4],
  ["pt", 5],
  ["sob", 6],
  ["nd", 7],
];

// "8", "8:30" → minutes; outside the day → null
function parseMinutes(text: string): number | null {
  const [h, m = "0"] = text.split(":");
  const result = Number(h) * 60 + Number(m);
  return Number(h) > 23 || Number(m) > 59 ? null : result;
}

export function parseQuickAdd(
  text: string,
  today: IsoDate,
  templates: { id: string; name: string }[],
  kinds: ActivityKind[],
): QuickAdd {
  const lower = ` ${text.toLowerCase()} `;
  const hasWord = (s: string) => lower.includes(` ${s} `);

  let date = today;
  if (hasWord("jutro")) date = addDays(today, 1);
  for (const [abbreviation, weekday] of WEEKDAYS) {
    // The next such day after today (today's weekday = in a week)
    if (hasWord(abbreviation)) date = addDays(today, ((weekday - weekdayOf(today) + 6) % 7) + 1);
  }

  const range = lower.match(/(\d{1,2}(?::\d{2})?)\s?[–-]\s?(\d{1,2}(?::\d{2})?)/);
  const single = lower.match(/\d{1,2}:\d{2}/);
  let startMin: number | null = null;
  let endMin: number | null = null;
  if (range) {
    const from = parseMinutes(range[1]);
    const to = parseMinutes(range[2]);
    if (from !== null && to !== null) {
      startMin = from;
      endMin = to;
    }
  } else if (single) {
    startMin = parseMinutes(single[0]);
  }

  // Whole words: a template called "A" must not match every text with the letter "a"
  const template = templates.find((t) => hasWord(t.name.toLowerCase())) ?? null;
  const activity = kinds.find((k) => hasWord(k.name.toLowerCase())) ?? null;
  const isBlock = lower.startsWith(" blok ");
  const isHabit = lower.startsWith(" nawyk ");
  const type: QuickAdd["type"] = isBlock
    ? "block"
    : isHabit
      ? "habit"
      : /bieg/.test(lower)
        ? "run"
        : /siłown|silown|trening/.test(lower)
          ? "gym"
          : activity
            ? "other"
            : hasWord("sen")
              ? "sleep"
              : template
                ? "gym"
                : "block";

  const { distanceKm, kind } = parseQuickRun(text);
  const title = text
    .replace(/^\s*(blok|nawyk)(\s+|$)/i, "")
    .replace(/(\d{1,2}(:\d{2})?)\s?[–-]\s?(\d{1,2}(:\d{2})?)|\d{1,2}:\d{2}/g, "")
    .split(/\s+/)
    .filter((s) => s !== "" && s.toLowerCase() !== "jutro" && s.toLowerCase() !== "dziś" && !WEEKDAYS.some(([d]) => d === s.toLowerCase()))
    .join(" ");

  return {
    type,
    date,
    startMin,
    endMin,
    distanceKm,
    runKind: kind,
    template: type === "gym" ? template : null,
    activity: type === "other" ? activity : null,
    title: title === "" ? "" : title[0].toUpperCase() + title.slice(1),
  };
}
