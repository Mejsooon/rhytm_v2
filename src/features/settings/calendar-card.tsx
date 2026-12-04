"use client";

// Karta „Widok” (S2SettingsCalendar): każda zmiana zapisuje się od razu, błąd cofa wybór.
import { useState } from "react";
import Link from "next/link";

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Segment,
  Switch,
} from "@/components/controls";
import type { CalendarSettings } from "@/features/calendar/settings";
import { saveCalendarSettings } from "@/features/calendar/settings-actions";

const OPIS_WIDOKU = {
  dzien: "Jeden dzień z godzinami",
  tydzien: "Pn–Nd z godzinami",
  miesiac: "Cały miesiąc, bez godzin",
} as const;

function Wiersz({ nazwa, opis, children }: { nazwa: string; opis: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-border py-3.5 first:border-t-0 max-[799px]:flex-wrap">
      <div className="min-w-0">
        <div className="font-medium">{nazwa}</div>
        <div className="text-[13px] text-muted-foreground">{opis}</div>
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

  async function zapisz(patch: Partial<CalendarSettings>, ok = "Zapisano") {
    const przed = stan;
    setStan({ ...przed, ...patch });
    let wynik;
    try {
      wynik = await saveCalendarSettings(patch);
    } catch {
      wynik = { ok: false as const, message: "Nie udało się zapisać. Spróbuj ponownie." };
    }
    if (!wynik.ok) setStan(przed);
    setKomunikat(wynik.ok ? ok : wynik.message);
  }

  return (
    <Card data-testid="karta-widok">
      <CardHeader>
        <div>
          <CardTitle as="h2">Widok</CardTitle>
          <CardDescription>Jak kalendarz otwiera się po wejściu.</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="max-[799px]:px-4">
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
        <Wiersz nazwa="Pokazuj odnowienia subskrypcji" opis="Chipy ze stron typu Subskrypcje nad dniem">
          <Switch
            ariaLabel="Pokazuj odnowienia subskrypcji"
            checked={stan.showRenewals}
            onChange={(showRenewals) => void zapisz({ showRenewals })}
          />
        </Wiersz>
        <Wiersz nazwa="Numery tygodni" opis="W widoku miesiąca i mini-kalendarzu">
          <Switch
            ariaLabel="Numery tygodni"
            checked={stan.weekNumbers}
            onChange={(weekNumbers) => void zapisz({ weekNumbers })}
          />
        </Wiersz>
      </CardContent>
      <CardFooter>
        <span role="status" className="text-[13px] text-muted-foreground">
          {komunikat}
        </span>
        <Button asChild>
          <Link href="/kalendarz">Otwórz kalendarz</Link>
        </Button>
      </CardFooter>
    </Card>
  );
}
