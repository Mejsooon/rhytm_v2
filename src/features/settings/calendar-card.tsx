"use client";

// Karty „Widok” i „Potwierdzanie bloków” (S2SettingsCalendar): każda zmiana zapisuje się od razu, błąd cofa wybór.
import { useState } from "react";

import { Dropdown, Segment, Switch } from "@/components/controls";
import type { CalendarSettings } from "@/features/calendar/settings";
import { saveCalendarSettings } from "@/features/calendar/settings-actions";

const OPIS_WIDOKU = {
  dzien: "Jeden dzień z godzinami",
  tydzien: "Pn–Nd z godzinami",
  miesiac: "Cały miesiąc, bez godzin",
} as const;

// Godzina podsumowania: 19:00–23:00 co 30 min (jak check w bazie)
const GODZINY_PODSUMOWANIA = Array.from({ length: 9 }, (_, i) => {
  const min = 1140 + i * 30;
  return { value: String(min), label: `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}` };
});

function Wiersz({ nazwa, opis, children }: { nazwa: string; opis: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-4 border-t border-border px-6 py-2">
      <div className="min-w-0">
        <div className="truncate text-sm font-medium leading-5">{nazwa}</div>
        <div className="truncate text-[12.5px] leading-[17px] text-muted-foreground">{opis}</div>
      </div>
      {children}
    </div>
  );
}

export function CalendarSettingsCard({ settings }: { settings: CalendarSettings }) {
  const [stan, setStan] = useState(settings);
  // Next 16 zachowuje stan trasy (Activity), więc nowe dane z serwera trzeba przejąć
  const [dla, setDla] = useState(settings);
  if (dla !== settings) {
    setDla(settings);
    setStan(settings);
  }
  const [komunikat, setKomunikat] = useState("Zmiany zapisują się od razu.");
  const [komunikatPotw, setKomunikatPotw] = useState("");

  async function zapisz(patch: Partial<CalendarSettings>, ok = "Zapisano", pokaz = setKomunikat) {
    const przed = stan;
    setStan((s) => ({ ...s, ...patch }));
    let wynik;
    try {
      wynik = await saveCalendarSettings(patch);
    } catch {
      wynik = { ok: false as const, message: "Nie udało się zapisać. Spróbuj ponownie." };
    }
    // Błąd cofa tylko pola tej zmiany (inna szybka zmiana w tym czasie zostaje)
    if (!wynik.ok) {
      const cofniete = Object.fromEntries(
        Object.keys(patch).map((k) => [k, przed[k as keyof CalendarSettings]]),
      ) as Partial<CalendarSettings>;
      setStan((s) => ({ ...s, ...cofniete }));
    }
    pokaz(wynik.ok ? ok : wynik.message);
  }
  const zapiszPotw = (patch: Partial<CalendarSettings>) => void zapisz(patch, "Zapisano", setKomunikatPotw);
  const godzinaPodsumowania = GODZINY_PODSUMOWANIA.find((g) => g.value === String(stan.eveningSummaryMin))?.label;

  return (
    <>
      <section data-testid="karta-widok" className="grid grid-cols-[260px_minmax(0,1fr)] gap-x-10 py-6">
        <div>
          <h2 className="mb-1.5 text-base font-medium tracking-tight">Widok</h2>
          <p className="text-[13.5px] leading-5 text-muted-foreground">Jak Kalendarz otwiera się po wejściu.</p>
        </div>
        <div className="rounded-xl border border-border bg-card shadow-xs">
          <div className="flex min-h-12 items-center justify-between gap-3 px-6 py-2">
            <span className="kk">:: 02 · <b>Widok</b></span>
            <span role="status" className="kk">{komunikat}</span>
          </div>
          <Wiersz nazwa="Widok domyślny" opis={OPIS_WIDOKU[stan.view]}>
            <Segment
              ariaLabel="Widok domyślny"
              value={stan.view}
              onChange={(view) => void zapisz({ view }, `Zapisano. Domyślny widok kalendarza: ${{ dzien: "dzień", tydzien: "tydzień", miesiac: "miesiąc" }[view]}`)}
              options={[
                { value: "dzien", label: "Dzień" },
                { value: "tydzien", label: "Tydzień" },
                { value: "miesiac", label: "Miesiąc" },
              ]}
            />
          </Wiersz>
          <Wiersz nazwa="Domyślna długość bloku" opis="Po kliknięciu w pustą godzinę">
            <Segment
              ariaLabel="Domyślna długość bloku"
              value={String(stan.blockMin)}
              onChange={(v) => void zapisz({ blockMin: Number(v) as CalendarSettings["blockMin"] }, `Zapisano. Nowy blok trwa ${{ 30: "30 min", 60: "1 h", 90: "1,5 h" }[Number(v) as 30 | 60 | 90]}`)}
              options={[
                { value: "30", label: "30 min" },
                { value: "60", label: "1 h" },
                { value: "90", label: "1,5 h" },
              ]}
            />
          </Wiersz>
          <Wiersz nazwa="Odnowienia subskrypcji" opis="Chipy z modułu Pieniądze nad dniem">
            <Switch
              ariaLabel="Odnowienia subskrypcji"
              checked={stan.showRenewals}
              onChange={(showRenewals) => void zapisz({ showRenewals })}
            />
          </Wiersz>
          <Wiersz nazwa="Daty ze Stron" opis="Z kolumn z włączonym „Pokaż w Kalendarzu”">
            <Switch
              ariaLabel="Daty ze Stron"
              checked={stan.showPages}
              onChange={(showPages) => void zapisz({ showPages })}
            />
          </Wiersz>
          <Wiersz nazwa="Numery tygodni" opis="W widoku miesiąca i w mini-kalendarzu">
            <Switch
              ariaLabel="Numery tygodni"
              checked={stan.weekNumbers}
              onChange={(weekNumbers) => void zapisz({ weekNumbers })}
            />
          </Wiersz>
        </div>
      </section>
      <section data-testid="karta-potwierdzanie" className="grid grid-cols-[260px_minmax(0,1fr)] gap-x-10 py-6">
        <div>
          <h2 className="mb-1.5 text-base font-medium tracking-tight">Potwierdzanie bloków</h2>
          <p className="text-[13.5px] leading-5 text-muted-foreground">
            Blok liczy się jako zrobiony dopiero, gdy to potwierdzisz. Niepotwierdzone nie wchodzą do statystyk.
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card shadow-xs">
          <div className="flex min-h-12 items-center justify-between gap-3 px-6 py-2">
            <span className="kk">:: 03 · <b>Potwierdzanie bloków</b></span>
            <span role="status" className="kk">{komunikatPotw}</span>
          </div>
          <Wiersz nazwa="Pytaj „Jak poszło?” po końcu bloku" opis="Na ekranie Dziś, gdy blok się skończy">
            <Switch
              ariaLabel="Pytaj po końcu bloku"
              checked={stan.confirmAsk}
              onChange={(confirmAsk) => zapiszPotw({ confirmAsk })}
            />
          </Wiersz>
          <Wiersz
            nazwa="Wieczorne podsumowanie dnia"
            opis={stan.eveningSummary ? `O ${godzinaPodsumowania} — ile bloków zrobione, co przenieść na jutro` : "Wyłączone"}
          >
            <div className="flex items-center gap-2">
              <Switch
                ariaLabel="Wieczorne podsumowanie"
                checked={stan.eveningSummary}
                onChange={(eveningSummary) => zapiszPotw({ eveningSummary })}
              />
              <Dropdown
                variant="select"
                ariaLabel="Godzina podsumowania"
                width={92}
                disabled={!stan.eveningSummary}
                value={String(stan.eveningSummaryMin)}
                onChange={(v) => zapiszPotw({ eveningSummaryMin: Number(v) })}
                options={GODZINY_PODSUMOWANIA}
              />
            </div>
          </Wiersz>
          <Wiersz
            nazwa="Rutyny oznaczaj automatycznie"
            opis="Gdy odhaczysz wszystkie zadania rutyny, blok sam stanie się zrobiony"
          >
            <Switch
              ariaLabel="Rutyny automatycznie"
              checked={stan.autoRoutines}
              onChange={(autoRoutines) => zapiszPotw({ autoRoutines })}
            />
          </Wiersz>
        </div>
      </section>
    </>
  );
}
