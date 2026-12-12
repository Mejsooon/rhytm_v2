"use client";

// Zakończony trening pokazuje podsumowanie; „Edytuj” otwiera ten sam wpis, „Gotowe” wraca.
import { useState } from "react";

import { GymLog } from "./gym-log";
import { GymSummary } from "./gym-summary";
import type { WorkoutData } from "./load-sport";

// initial: termin z adresu (szybkie dodawanie z godziną), gdy otwarty plan ma inny; plan zmienia dopiero zapis
export function GymView({ data, initial = null }: { data: WorkoutData; initial?: { date: string; start: string } | null }) {
  // Wpis zostaje otwarty, aż sam powie, że skończył: trening bywa już zapisany, a okno ma jeszcze błąd do ponowienia
  const [wpis, setWpis] = useState(!data.session.completed);
  // Next trzyma ekran w pamięci, więc po „Anuluj” zaplanowany trening otwiera się następnym razem od nowa
  const [proba, setProba] = useState(0);
  return data.session.completed && !wpis ? (
    <GymSummary data={data} onEdit={() => setWpis(true)} />
  ) : (
    <GymLog
      key={`${proba}|${initial?.date}|${initial?.start}`}
      data={data}
      initial={data.session.completed ? null : initial}
      onDone={() => setWpis(false)}
      onCancelled={() => setProba(proba + 1)}
    />
  );
}
