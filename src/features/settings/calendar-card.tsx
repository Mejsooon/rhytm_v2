"use client";

// Karty „Widok” i „Potwierdzanie bloków” (CMSettingsCalendar)
import type { CalendarSettings } from "@/features/calendar/settings";
import { saveCalendarSettings } from "@/features/calendar/settings-actions";
import { useAutosave } from "./autosave";
import { hourOptions, Pick, Row, RowError, Section, Seg, Toggle } from "./section";

const OPIS_WIDOKU = {
  dzien: "Jeden dzień z dokładną siatką",
  tydzien: "Siedem dni obok siebie",
  miesiac: "Cały miesiąc z chipami bloków",
} as const;

const naGodzine = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

export function CalendarSettingsCard({ settings }: { settings: CalendarSettings }) {
  const { value, set, error } = useAutosave(settings, saveCalendarSettings);
  const godzina = naGodzine(value.eveningSummaryMin);

  return (
    <>
      <Section testId="karta-widok" nr="02" title="Widok" description="Jak Kalendarz otwiera się po wejściu.">
        <RowError>{error}</RowError>
        <Row title="Widok domyślny" description={OPIS_WIDOKU[value.view]}>
          <Seg
            label="Widok domyślny"
            value={value.view}
            onChange={(view) => set({ view })}
            options={[
              { value: "dzien", label: "Dzień" },
              { value: "tydzien", label: "Tydzień" },
              { value: "miesiac", label: "Miesiąc" },
            ]}
          />
        </Row>
        <Row title="Domyślna długość bloku" description="Po kliknięciu w pustą godzinę">
          <Seg
            label="Domyślna długość bloku"
            mono
            value={String(value.blockMin)}
            onChange={(v) => set({ blockMin: Number(v) as CalendarSettings["blockMin"] })}
            options={[
              { value: "30", label: "30 min" },
              { value: "45", label: "45 min" },
              { value: "60", label: "1 h" },
              { value: "90", label: "1,5 h" },
            ]}
          />
        </Row>
        <Row title="Odnowienia subskrypcji" description="Chipy z modułu Pieniądze nad dniem">
          <Toggle label="Odnowienia subskrypcji" checked={value.showRenewals} onChange={(showRenewals) => set({ showRenewals })} />
        </Row>
        <Row title="Daty ze Stron" description="Z kolumn z włączonym „Pokaż w Kalendarzu”">
          <Toggle label="Daty ze Stron" checked={value.showPages} onChange={(showPages) => set({ showPages })} />
        </Row>
        <Row title="Numery tygodni" description="W widoku miesiąca i w mini-kalendarzu">
          <Toggle label="Numery tygodni" checked={value.weekNumbers} onChange={(weekNumbers) => set({ weekNumbers })} />
        </Row>
      </Section>
      <Section
        testId="karta-potwierdzanie"
        nr="03"
        title="Potwierdzanie bloków"
        description="Blok liczy się jako zrobiony dopiero, gdy to potwierdzisz. Niepotwierdzone nie wchodzą do statystyk."
      >
        <Row title="Pytaj „Jak poszło?” po końcu bloku" description="Na ekranie Dziś i w powiadomieniu">
          <Toggle label="Pytaj po końcu bloku" checked={value.confirmAsk} onChange={(confirmAsk) => set({ confirmAsk })} />
        </Row>
        <Row
          title="Wieczorne podsumowanie dnia"
          description={value.eveningSummary ? `O ${godzina} — ile bloków zrobione, co przenieść na jutro` : "Wyłączone"}
        >
          <Toggle label="Wieczorne podsumowanie" checked={value.eveningSummary} onChange={(eveningSummary) => set({ eveningSummary })} />
          <Pick
            label="Godzina podsumowania"
            mono
            width={92}
            disabled={!value.eveningSummary}
            value={godzina}
            onChange={(v) => set({ eveningSummaryMin: Number(v.slice(0, 2)) * 60 + Number(v.slice(3)) })}
            options={hourOptions(1140, 1380, 30)}
          />
        </Row>
        <Row title="Rutyny oznaczaj automatycznie" description="Gdy odhaczysz wszystkie zadania rutyny, blok sam stanie się zrobiony">
          <Toggle label="Rutyny automatycznie" checked={value.autoRoutines} onChange={(autoRoutines) => set({ autoRoutines })} />
        </Row>
      </Section>
    </>
  );
}
