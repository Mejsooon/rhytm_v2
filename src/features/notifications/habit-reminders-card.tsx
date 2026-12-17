"use client";

import * as React from "react";
import Link from "next/link";

import { useTrackSave } from "@/features/settings/autosave";
import { HabitIcon } from "@/features/habits/habit-icon";
import type { HabitColorKey, HabitIconKey } from "@/features/habits/model";
import { hourOptions, Pick, Row, RowError, Section, Toggle } from "@/features/settings/section";
import { setHabitReminder } from "./actions";

export type HabitReminderItem = {
  id: string;
  name: string;
  icon: HabitIconKey;
  color: HabitColorKey;
  schedule: string;
  remindAt: string | null; // HH:MM, null = off
};

const DEFAULT_TIME = "20:30";

export function HabitRemindersCard({
  habits,
  disabled,
}: {
  habits: HabitReminderItem[];
  disabled: boolean;
}) {
  // Times set during this visit (optimistic) and the last saved ones, restored on error
  const [times, setTimes] = React.useState<Record<string, string | null>>(
    {},
  );
  const saved = React.useRef<Record<string, string | null>>({});
  const [error, setError] = React.useState<string | null>(null);
  const track = useTrackSave();

  async function save(habit: HabitReminderItem, value: string | null) {
    setError(null);
    setTimes((g) => ({ ...g, [habit.id]: value }));
    let result: Awaited<ReturnType<typeof setHabitReminder>>;
    try {
      result = await track(setHabitReminder(habit.id, value));
    } catch {
      result = { ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." };
    }
    if (result.ok) {
      saved.current[habit.id] = value;
      return;
    }
    const previous =
      habit.id in saved.current ? saved.current[habit.id] : habit.remindAt;
    setTimes((g) => ({ ...g, [habit.id]: previous }));
    setError(result.message);
  }

  return (
    <Section
      testId="habit-reminders-card"
      nr="04"
      title="Przypomnienia nawyków"
      description={disabled ? "Włącz „Przypomnienia nawyków” w Rodzajach, żeby ustawić godziny." : "Każdy nawyk może mieć własną godzinę albo nie przypominać wcale."}
    >
      {habits.length === 0 ? (
        <p className="m-0 border-t border-black/[.07] px-6 py-4 text-[13px] text-muted-foreground">
          Nie masz jeszcze nawyków.{" "}
          <Link href="/nawyki" className="font-medium text-foreground underline">
            Przejdź do Nawyków
          </Link>
        </p>
      ) : (
        habits.map((h) => {
          const time = h.id in times ? times[h.id] : h.remindAt;
          // With reminders turned off the row shows "off", but the saved time stays
          const enabled = time !== null && !disabled;
          return (
            <Row
              key={h.id}
              label={h.name}
              title={h.name}
              description={h.schedule}
              muted={disabled}
              icon={<span className="grid size-8 flex-none place-items-center"><HabitIcon icon={h.icon} color={h.color} /></span>}
            >
              {enabled && time !== null ? (
                <Pick
                  label={`${h.name}: godzina przypomnienia`}
                  value={time}
                  options={hourOptions(0, 1425, 15, time)}
                  width={92}
                  mono
                  onChange={(v) => void save(h, v)}
                />
              ) : (
                <span className="text-xs text-muted-foreground">bez przypomnienia</span>
              )}
              <Toggle label={`Przypomnienie: ${h.name}`} checked={enabled} disabled={disabled} onChange={(v) => void save(h, v ? DEFAULT_TIME : null)} />
            </Row>
          );
        })
      )}
      <RowError>{error}</RowError>
    </Section>
  );
}
