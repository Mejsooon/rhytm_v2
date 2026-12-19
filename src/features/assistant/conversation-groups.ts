import type { IsoDate } from "@/components/controls/calendar-math";
import { weekdayOf } from "@/features/calendar/view-range";
import { foldText } from "@/features/pages/table-model";
import { DAYS } from "@/features/sport/week-model";
import { weekStart } from "@/features/today/model";
import { localClock } from "@/features/travel/model";
import { formatClockTime } from "@/lib/time/timezones";
import type { ConversationSummary } from "./load-conversations";

export type ChatClock = { timezone: string; today: IsoDate; weekStart: "mon" | "sun"; clock: "12" | "24" };
export type ConversationGroup = { title: string; items: { entry: ConversationSummary; when: string }[] };

// Keeps the order of the list and leaves out empty groups
export function groupConversations(entries: ConversationSummary[], { timezone, today, weekStart: firstDay, clock }: ChatClock, query: string): ConversationGroup[] {
  const groups: ConversationGroup[] = [
    { title: "Dziś", items: [] },
    { title: "W tym tygodniu", items: [] },
    { title: "Wcześniej", items: [] },
  ];
  const firstDate = weekStart(today, firstDay);
  const text = foldText(query.trim());
  for (const entry of entries) {
    if (!foldText(entry.title).includes(text)) continue;
    const { today: date, nowMin } = localClock(timezone, new Date(entry.lastMessageAt));
    if (date >= today) groups[0].items.push({ entry, when: formatClockTime(Math.floor(nowMin / 60), nowMin % 60, clock) });
    else if (date >= firstDate) groups[1].items.push({ entry, when: DAYS[weekdayOf(date)] });
    else {
      const [year, month, day] = date.split("-");
      groups[2].items.push({ entry, when: `${Number(day)}.${month}${year === today.slice(0, 4) ? "" : `.${year}`}` });
    }
  }
  return groups.filter((g) => g.items.length > 0);
}
