"use client";

// Karta „Przypomnienia nawyków” (Ustawienia → Powiadomienia, CMSettingsNotifications):
// każdy nawyk z godziną przypomnienia albo plakietką „wyłączone” i przełącznikiem.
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
  schedule: string; // „codziennie”, „pn, śr, pt, nd”, „4× w tygodniu”
  remindAt: string | null; // 'HH:MM' albo null = wyłączone
};

// Godzina włączenia przypomnienia = domyślna godzina okna nawyku (decyzja C14)
const DOMYSLNA_GODZINA = "20:30";

export function HabitRemindersCard({
  habits,
  disabled,
}: {
  habits: HabitReminderItem[];
  // „Przypomnienia o nawykach” wyłączone: wiersze wyszarzone (C13)
  disabled: boolean;
}) {
  // Godziny ustawione w tej wizycie (optymistycznie) i ostatnio zapisane (do cofnięcia przy błędzie)
  const [godziny, setGodziny] = React.useState<Record<string, string | null>>(
    {},
  );
  const zapisane = React.useRef<Record<string, string | null>>({});
  const [blad, setBlad] = React.useState<string | null>(null);
  const track = useTrackSave();

  async function ustaw(nawyk: HabitReminderItem, wartosc: string | null) {
    setBlad(null);
    setGodziny((g) => ({ ...g, [nawyk.id]: wartosc }));
    let wynik: Awaited<ReturnType<typeof setHabitReminder>>;
    try {
      wynik = await track(setHabitReminder(nawyk.id, wartosc));
    } catch {
      wynik = { ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." };
    }
    if (wynik.ok) {
      zapisane.current[nawyk.id] = wartosc;
      return;
    }
    const poprzednia =
      nawyk.id in zapisane.current ? zapisane.current[nawyk.id] : nawyk.remindAt;
    setGodziny((g) => ({ ...g, [nawyk.id]: poprzednia }));
    setBlad(wynik.message);
  }

  return (
    <Section
      testId="karta-przypomnienia-nawykow"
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
          const godzina = h.id in godziny ? godziny[h.id] : h.remindAt;
          // Przy wyłączonych przypomnieniach pokazane jako wyłączone; zapisana godzina zostaje
          const wlaczone = godzina !== null && !disabled;
          return (
            <Row
              key={h.id}
              label={h.name}
              title={h.name}
              description={h.schedule}
              muted={disabled}
              icon={<span className="grid size-8 flex-none place-items-center"><HabitIcon icon={h.icon} color={h.color} /></span>}
            >
              {wlaczone && godzina !== null ? (
                <Pick
                  label={`${h.name}: godzina przypomnienia`}
                  value={godzina}
                  options={hourOptions(0, 1425, 15, godzina)}
                  width={92}
                  mono
                  onChange={(v) => void ustaw(h, v)}
                />
              ) : (
                <span className="text-xs text-muted-foreground">bez przypomnienia</span>
              )}
              <Toggle label={`Przypomnienie: ${h.name}`} checked={wlaczone} disabled={disabled} onChange={(v) => void ustaw(h, v ? DOMYSLNA_GODZINA : null)} />
            </Row>
          );
        })
      )}
      <RowError>{blad}</RowError>
    </Section>
  );
}
