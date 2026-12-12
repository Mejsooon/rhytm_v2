"use client";

// Zakończony trening pokazuje podsumowanie; „Edytuj” otwiera ten sam wpis, „Gotowe” wraca.
import { useState } from "react";

import { GymLog } from "./gym-log";
import { GymSummary } from "./gym-summary";
import type { WorkoutData } from "./load-sport";

export function GymView({ data }: { data: WorkoutData }) {
  // Wpis zostaje otwarty, aż sam powie, że skończył: trening bywa już zapisany, a okno ma jeszcze błąd do ponowienia
  const [wpis, setWpis] = useState(!data.session.completed);
  // Next trzyma ekran w pamięci, więc po „Anuluj” zaplanowany trening otwiera się następnym razem od nowa
  const [proba, setProba] = useState(0);
  return data.session.completed && !wpis ? (
    <GymSummary data={data} onEdit={() => setWpis(true)} />
  ) : (
    <GymLog key={proba} data={data} onDone={() => setWpis(false)} onCancelled={() => setProba(proba + 1)} />
  );
}
