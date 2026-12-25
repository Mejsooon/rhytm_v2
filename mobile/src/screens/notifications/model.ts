import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import type { PhoneCalendar, PhoneNotifications } from "@/features/phone/contract";
import type { TodayBlock } from "@/features/today/status-model";
import { dm, localClock } from "@/features/travel/model";

import { type Clock, clockText, dayText, joined, tasksDone, weekdayShort } from "~/screens/today/words";

export type Notification = PhoneNotifications["items"][number];

const monthOf = (day: IsoDate) => `${day.slice(0, 8)}01`;
// The questions of the last 30 days and a week ahead for moving a block. Whole months, so that the copy kept for offline
// is not for another range every day.
export const rangeOf = (today: IsoDate) => ({ from: monthOf(addDays(today, -30)), to: addDays(monthOf(addDays(monthOf(addDays(today, 8)), 31)), -1) });

export function groupsOf<Entry extends Pick<Notification, "createdAt">>(items: Entry[], timezone: string, today: IsoDate) {
  const yesterday = addDays(today, -1);
  const nameOf = ({ createdAt }: Entry) => {
    const day = localClock(timezone, new Date(createdAt)).today;
    return day >= today ? "Dziś" : day === yesterday ? "Wczoraj" : "Wcześniej";
  };
  return ["Dziś", "Wczoraj", "Wcześniej"].map((name) => ({ name, items: items.filter((item) => nameOf(item) === name) })).filter((group) => group.items.length > 0);
}

export function whenText(createdAt: string, { timezone, clock }: Pick<PhoneNotifications, "timezone" | "clock">, today: IsoDate): string {
  const at = localClock(timezone, new Date(createdAt));
  if (at.today >= addDays(today, -1)) return clockText(at.nowMin, clock);
  return at.today > addDays(today, -7) ? `${weekdayShort(at.today)}.` : dm(at.today);
}

type Blocks = { blocks: TodayBlock[]; occurrences: PhoneCalendar["occurrences"] };

// The block a question is about. A one-off block that was moved has another date than in the question.
export function blockOf({ block: asked }: Notification, { blocks, occurrences }: Blocks): TodayBlock | null {
  if (!asked) return null;
  const moved = occurrences.find(({ blockId, recurring }) => blockId === asked.blockId && !recurring)?.key;
  return blocks.find(({ key }) => key === `${asked.blockId}:${asked.date}`) ?? blocks.find(({ key }) => key === moved) ?? null;
}

const ANSWERS: Partial<Record<TodayBlock["status"], string>> = { done: "zrobiony", partial: "zrobiony częściowo", missed: "niezrobiony" };

// What the row says, and whether it still asks
export function rowOf(item: Notification, block: TodayBlock | null, today: IsoDate, clock: Clock): { title: string; text: string; isAsking: boolean } {
  // The icon already says which module it comes from
  const text = item.body.replace(/^(Kalendarz|Sport) · /, "").replace(" · potwierdź na Dziś", "").replaceAll(" · ", ", ");
  if (!block) return { title: item.title, text, isAsking: false };
  const answer = block.status === "planned" ? `przeniesiony na ${dayText(block.day, today)}, ${clockText(block.startMin, clock)}` : ANSWERS[block.status];
  if (answer) return { title: block.title, text: answer, isAsking: false };
  return { title: item.title, text: joined(text, tasksDone(block)), isAsking: block.status === "pending" };
}

// Every notification as a row of the list, the newest first
export function rowsOf(items: Notification[], blocks: Blocks | null, isRead: (item: Notification) => boolean, today: IsoDate, clock: Clock) {
  const asked = new Set<string>();
  return items.map((item) => {
    const block = blocks && blockOf(item, blocks);
    const row = rowOf(item, block, today, clock);
    // A block that was moved is asked about again: only the newest question can be answered
    const isAsking = row.isAsking && !!block && !asked.has(block.key);
    if (block) asked.add(block.key);
    const isAnswered = !!block && block.status !== "pending" && block.status !== "running";
    return { ...item, ...row, isAsking, block, isNew: !isRead(item) && !isAnswered };
  });
}
export type NotificationRow = ReturnType<typeof rowsOf>[number];

const LATER: [string, string][] = [["/hasla", "Hasła"]];

// Where a notification leads: a screen of the phone, or the name of one that is not here yet
export function targetOf({ url }: Pick<Notification, "url">, block: TodayBlock | null): { day: IsoDate } | { habitId: string } | { conversation: string | null } | { workout: string } | { month: string | null } | { planWeek: number } | { path: "/dzis" | "/nawyki" | "/moduly/pieniadze/subskrypcje" | "/moduly/nauka" | "/moduly/nauka/kursy" | `/moduly/nauka/kurs/${string}` | "/moduly/odzywianie" | "/moduly/odzywianie/plan" | "/moduly/odzywianie/przepisy" | `/moduly/odzywianie/przepis/${string}` | "/moduly/projekty" | `/moduly/projekty/projekt/${string}` | "/moduly/strony" | `/moduly/strony/${string}` | "/moduly/podroze" | `/moduly/podroze/wyjazd/${string}` | "/moduly/sport" | "/moduly/sport/trwa" | `/moduly/sport/${"szablony" | "cwiczenia"}/${string}` | "/moduly/ustawienia" | "/moduly/ustawienia/powiadomienia" | "/moduly/ustawienia/kategorie" | "/moduly/ustawienia/asystent" | "/moduly/kosz" | "/moduly/sport/szablony" } | { later: string } {
  if (block) return { day: block.day };
  const day = url.match(/^\/kalendarz\?(?:.*&)?data=(\d{4}-\d{2}-\d{2})/)?.[1];
  if (day) return { day };
  const habitId = url.match(/^\/nawyki\/([0-9a-f-]{36})$/)?.[1];
  if (habitId) return { habitId };
  if (url.startsWith("/nawyki")) return { path: "/nawyki" };
  if (url.startsWith("/rozmowy")) return { conversation: url.match(/^\/rozmowy\/([0-9a-f-]{36})/)?.[1] ?? null };
  const later = LATER.find(([path]) => url.startsWith(path));
  if (later) return { later: later[1] };
  if (url.startsWith("/ustawienia/kosz")) return { path: "/moduly/kosz" };
  if (url.startsWith("/ustawienia/asystent")) return { path: "/moduly/ustawienia/asystent" };
  if (url.startsWith("/ustawienia/kalendarz")) return { path: "/moduly/ustawienia/kategorie" };
  if (url.startsWith("/ustawienia")) return { path: url.startsWith("/ustawienia/powiadomienia") ? "/moduly/ustawienia/powiadomienia" : "/moduly/ustawienia" };
  if (url.startsWith("/odzywianie/przepisy")) {
    const recipeId = url.match(/[?&]przepis=([0-9a-f-]{36})/)?.[1];
    return { path: recipeId ? `/moduly/odzywianie/przepis/${recipeId}` : "/moduly/odzywianie/przepisy" };
  }
  const planWeek = url.match(/^\/odzywianie\/plan\?(?:.*&)?tydzien=(-?\d{1,3})\b/)?.[1];
  if (planWeek) return { planWeek: Number(planWeek) };
  if (url.startsWith("/odzywianie")) return { path: url.startsWith("/odzywianie/plan") ? "/moduly/odzywianie/plan" : "/moduly/odzywianie" };
  if (url.startsWith("/podroze")) {
    const tripId = url.match(/^\/podroze\/([0-9a-f-]{36})/)?.[1];
    return { path: tripId ? `/moduly/podroze/wyjazd/${tripId}` : "/moduly/podroze" };
  }
  if (url.startsWith("/strony")) {
    const pageId = url.match(/^\/strony\/([0-9a-f-]{36})/)?.[1];
    const rowId = url.match(/[?&]wiersz=([0-9a-f-]{36})/)?.[1];
    return { path: pageId ? `/moduly/strony/${pageId}${rowId ? `?row=${rowId}` : ""}` : "/moduly/strony" };
  }
  if (url.startsWith("/projekty")) {
    const projectId = url.match(/^\/projekty\/([0-9a-f-]{36})/)?.[1];
    return { path: projectId ? `/moduly/projekty/projekt/${projectId}` : "/moduly/projekty" };
  }
  if (url.startsWith("/nauka")) {
    const courseId = url.match(/^\/nauka\/kursy\?(?:.*&)?kurs=([0-9a-f-]{36})/)?.[1];
    return { path: courseId ? `/moduly/nauka/kurs/${courseId}` : url.startsWith("/nauka/kursy") ? "/moduly/nauka/kursy" : "/moduly/nauka" };
  }
  if (url.startsWith("/pieniadze/subskrypcje")) return { path: "/moduly/pieniadze/subskrypcje" };
  // null: the current one, also when Money is open on another
  if (url.startsWith("/pieniadze")) return { month: url.match(/[?&]miesiac=(\d{4}-(?:0[1-9]|1[0-2]))/)?.[1] ?? null };
  if (!url.startsWith("/sport")) return { path: "/dzis" };
  if (url === "/sport/szablony") return { path: "/moduly/sport/szablony" };
  if (url === "/sport/trwa") return { path: "/moduly/sport/trwa" };
  const own = url.match(/^\/sport\/(szablony|cwiczenia)\/([0-9a-f-]{36})$/);
  if (own) return { path: `/moduly/sport/${own[1] as "szablony" | "cwiczenia"}/${own[2]}` };
  const id = url.match(/(?:\/sport\/trening\/|[?&]bieg=|[?&]wybrany=s:)([0-9a-f-]{36})/)?.[1];
  return id ? { workout: `s:${id}` } : { path: "/moduly/sport" };
}
