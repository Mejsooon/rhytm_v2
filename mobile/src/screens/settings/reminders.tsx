import { useState } from "react";

import type { PhoneSettings } from "@/features/phone/contract";

import { run } from "~/auth/session";
import { Button } from "~/components/button";
import { CardList } from "~/components/card";
import { TimeWheel } from "~/components/choices";
import { Expandable } from "~/components/form-rows";
import { Toggle } from "~/components/toggle";

import { clockOf, minutesOf, timeOf } from "./model";
import { Page, useSettings } from "./provider";
import { Group, SettingRow } from "./rows";
import { useSheet } from "./sheets";

type Reminded = PhoneSettings["notifications"]["habits"][number];

export function RemindersScreen() {
  const { data, send } = useSettings();
  const { show, close, sheet } = useSheet();
  const { habits, settings } = data.notifications;
  const open = (habit: Reminded) =>
    show({
      title: habit.name,
      subtitle: habit.schedule,
      body: (
        <ReminderForm
          remindAt={habit.remindAt}
          clock={data.clock}
          onSave={(remindAt) => {
            close();
            if (remindAt !== habit.remindAt) void send(() => run("setHabitReminder", habit.id, remindAt), undefined, { waits: true });
          }}
        />
      ),
    });
  return (
    <>
      <Page title="Przypomnienia nawyków" back="Powiadomienia" lead="Każdy nawyk ma własną godzinę.">
        <Group note={settings.habits ? undefined : "Przypomnienia nawyków są wyłączone w Rodzajach."}>
          {habits.length === 0 ? (
            <SettingRow title="Nie masz jeszcze nawyków" />
          ) : (
            habits.map((habit) => (
              <SettingRow key={habit.id} title={habit.name} detail={habit.schedule} value={habit.remindAt ? clockOf(habit.remindAt, data.clock) : "wyłączone"} onPress={() => open(habit)} />
            ))
          )}
        </Group>
      </Page>
      {sheet}
    </>
  );
}

function ReminderForm({ remindAt, clock, onSave }: { remindAt: string | null; clock: "12" | "24"; onSave: (remindAt: string | null) => void }) {
  const [isOn, setOn] = useState(remindAt !== null);
  const [time, setTime] = useState(minutesOf(remindAt ?? "08:00"));
  const [isOpen, setOpen] = useState(true);
  return (
    <>
      <CardList>
        <Toggle inCard label="Przypominaj" detail="na telefon, o wybranej godzinie" isOn={isOn} onChange={setOn} />
        {isOn && (
          <Expandable label="Godzina" value={clockOf(timeOf(time), clock)} isOpen={isOpen} onToggle={() => setOpen(!isOpen)}>
            <TimeWheel value={time} onChange={setTime} />
          </Expandable>
        )}
      </CardList>
      <Button label="Zapisz" onPress={() => onSave(isOn ? timeOf(time) : null)} />
    </>
  );
}
