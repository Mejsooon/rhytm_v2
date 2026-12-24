import { useRouter } from "expo-router";

import { Toggle } from "~/components/toggle";
import { CALENDAR_VIEWS, setStartView, useStartView } from "~/data/start-view";

import { clockOf, minutesOf, timeOf } from "./model";
import { Page, useSettings } from "./provider";
import { Group, SegmentRow, SettingRow } from "./rows";
import { Pick, useSheet } from "./sheets";

const LENGTHS = [
  { value: "30", label: "30 min" },
  { value: "45", label: "45 min" },
  { value: "60", label: "1 h" },
  { value: "90", label: "1,5 h" },
];
const FIRST_SUMMARY = minutesOf("19:00");
const SUMMARIES = Array.from({ length: 9 }, (_, i) => FIRST_SUMMARY + i * 30);

export function CalendarSettingsScreen() {
  const router = useRouter();
  const { data, set } = useSettings();
  const startView = useStartView();
  const { show, close, sheet } = useSheet();
  const { calendar, clock } = data;
  const timeText = (min: number) => clockOf(timeOf(min), clock);

  const pickSummary = () =>
    show({
      title: "Godzina podsumowania",
      subtitle: "Ile bloków się udało i co przenieść na jutro.",
      body: (
        <Pick
          options={SUMMARIES.map((value) => ({ value, label: timeText(value) }))}
          value={calendar.eveningSummaryMin}
          onPick={(eveningSummaryMin) => {
            set("calendar", { eveningSummaryMin });
            close();
          }}
        />
      ),
    });

  return (
    <>
      <Page title="Kalendarz">
        <Group title="Widok">
          <SegmentRow title="Otwieraj na" label="Otwieraj na" options={[...CALENDAR_VIEWS]} value={startView} onChange={setStartView} />
          <SegmentRow title="Nowy blok trwa" label="Nowy blok trwa" options={LENGTHS} value={String(calendar.blockMin)} onChange={(length) => set("calendar", { blockMin: Number(length) as typeof calendar.blockMin })} />
        </Group>
        <Group title="Pokazuj">
          <Toggle inCard label="Odnowienia subskrypcji" detail="z Pieniędzy, nad dniem" isOn={calendar.showRenewals} onChange={(showRenewals) => set("calendar", { showRenewals })} />
          <Toggle inCard label="Daty ze Stron" detail="z kolumn „Pokaż w Kalendarzu”" isOn={calendar.showPages} onChange={(showPages) => set("calendar", { showPages })} />
          <Toggle inCard label="Numery tygodni" detail="w widoku miesiąca" isOn={calendar.weekNumbers} onChange={(weekNumbers) => set("calendar", { weekNumbers })} />
        </Group>
        <Group title="Po bloku" note="Niepotwierdzone bloki nie wchodzą do statystyk.">
          <Toggle inCard label="Pytaj „Jak poszło?”" detail="na Dziś i w powiadomieniu" isOn={calendar.confirmAsk} onChange={(confirmAsk) => set("calendar", { confirmAsk })} />
          <Toggle inCard label="Rutyny zaliczaj same" detail="gdy odhaczysz wszystkie zadania" isOn={calendar.autoRoutines} onChange={(autoRoutines) => set("calendar", { autoRoutines })} />
          <Toggle inCard label="Podsumowanie dnia" isOn={calendar.eveningSummary} onChange={(eveningSummary) => set("calendar", { eveningSummary })} />
          {calendar.eveningSummary && <SettingRow title="Godzina podsumowania" value={timeText(calendar.eveningSummaryMin)} onPress={pickSummary} />}
        </Group>
        <Group>
          <SettingRow title="Kategorie" value={String(data.categories.filter(({ hidden }) => !hidden).length)} onPress={() => router.navigate("/moduly/ustawienia/kategorie")} />
        </Group>
      </Page>
      {sheet}
    </>
  );
}
