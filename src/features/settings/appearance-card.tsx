"use client";

// Karta „Wygląd i region” (NWSettings): tylko format godziny. Motyw, język i format daty to osobne projekty.
// Zmiana zapisuje się od razu, błąd cofa wybór.
import { useRef, useState } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle, Segment } from "@/components/controls";
import { saveClock } from "./actions";

export function AppearanceCard({ clock }: { clock: "24" | "12" }) {
  const [stan, setStan] = useState(clock);
  // Next 16 zachowuje stan trasy (Activity), więc nową wartość z serwera trzeba przejąć
  const [dla, setDla] = useState(clock);
  if (dla !== clock) {
    setDla(clock);
    setStan(clock);
  }
  // Ostatnia zapisana wartość: do niej wracamy po błędzie, także przy szybkim podwójnym kliknięciu
  const zapisany = useRef(clock);
  const [komunikat, setKomunikat] = useState("");

  async function zapisz(nowy: "24" | "12") {
    setStan(nowy);
    setKomunikat("");
    let wynik;
    try {
      wynik = await saveClock(nowy);
    } catch {
      wynik = { ok: false as const, message: "Nie udało się zapisać. Spróbuj ponownie." };
    }
    if (wynik.ok) zapisany.current = nowy;
    else setStan(zapisany.current);
    setKomunikat(wynik.ok ? "Zapisano" : wynik.message);
  }

  return (
    // Tylko web: telefon (CMSettings) nie ma tej karty
    <Card data-testid="karta-wyglad" className="max-[799px]:hidden">
      <CardHeader>
        <div>
          <CardTitle as="h2">Wygląd i region</CardTitle>
          <CardDescription>Zmiany zapisują się od razu na tym koncie.</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="py-1">
        <div className="flex flex-wrap items-center justify-between gap-2.5 py-3.5">
          <div className="min-w-0">
            <div className="font-medium">Format godziny</div>
            <div className="text-[13px] text-muted-foreground tabular-nums">
              {stan === "24" ? "np. 14:30 – 15:45" : "np. 2:30 PM – 3:45 PM"}
            </div>
          </div>
          <Segment
            ariaLabel="Format godziny"
            value={stan}
            onChange={(v) => void zapisz(v)}
            options={[
              { value: "24", label: "24 h" },
              { value: "12", label: "12 h" },
            ]}
          />
        </div>
        <p role="status" className="m-0 min-h-5 pb-3 text-[13px] text-muted-foreground">
          {komunikat}
        </p>
      </CardContent>
    </Card>
  );
}
