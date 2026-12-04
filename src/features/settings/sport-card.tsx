"use client";

import * as React from "react";

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  TextField,
} from "@/components/controls";
import type { TrackedSports } from "@/features/today/model";
import { saveTrackedSports } from "./actions";
import { CardFooter } from "./card-footer";

const BRAK_SPORTU = "Zaznacz co najmniej jeden sport.";

// Cel sesji w tygodniu: puste = bez celu, inaczej liczba całkowita 1–14
function parseGoal(tekst: string): number | null | "blad" {
  const t = tekst.trim();
  if (t === "") return null;
  return /^\d{1,2}$/.test(t) && Number(t) >= 1 && Number(t) <= 14 ? Number(t) : "blad";
}

// Karta „Twój sport” (NWSettings): od niej zależą kafelki „Ten tydzień” na Dziś i domyślny filtr w Sporcie.
// Cele biegu i treningów ustawia karta „Cele”, tu tylko sesje w tygodniu innych sportów.
export function SportCard({
  saved,
  kinds,
}: {
  saved: TrackedSports;
  kinds: { name: string; color: string }[];
}) {
  const [zapisane, setZapisane] = React.useState(saved);
  const [value, setValue] = React.useState(saved);
  // Teksty pól celu osobno, żeby „1” → „15” dało błąd, a nie ciche obcięcie
  const [cele, setCele] = React.useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(saved).map(([k, w]) => [k, w.goal === null ? "" : String(w.goal)])),
  );
  const [szkic, setSzkic] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [blad, setBlad] = React.useState<string>();
  const [swiezo, setSwiezo] = React.useState(false);

  // Wiersze: bieg, siłownia, rodzaje aktywności i własne sporty dodane z pola (klucz = nazwa małymi literami)
  const znane = new Set(kinds.map((k) => k.name.toLowerCase()));
  const wiersze = [
    { key: "run", name: "Bieg", opis: "dystans, czas, tempo", color: "#f59e0b" },
    { key: "gym", name: "Siłownia", opis: "ćwiczenia i serie", color: "#525252" },
    ...kinds.map((k) => ({ key: k.name.toLowerCase(), name: k.name, opis: "inny sport", color: k.color })),
    ...Object.keys(value)
      .filter((k) => k !== "run" && k !== "gym" && !znane.has(k))
      .map((k) => ({ key: k, name: k.charAt(0).toUpperCase() + k.slice(1), opis: "własny sport", color: "#7c3aed" })),
  ];

  const celeBlad = Object.entries(value).some(([k, w]) => w.on && k !== "run" && k !== "gym" && parseGoal(cele[k] ?? "") === "blad");
  const brakSportu = !Object.values(value).some((w) => w.on);
  const dirty = JSON.stringify(value) !== JSON.stringify(zapisane);
  const message = dirty ? "dirty" : swiezo ? "saved" : "idle";

  function ustaw(klucz: string, on: boolean) {
    setBlad(undefined);
    setSwiezo(false);
    setValue((v) => ({ ...v, [klucz]: { on, goal: v[klucz]?.goal ?? null } }));
  }

  function zmienCel(klucz: string, tekst: string) {
    setBlad(undefined);
    setSwiezo(false);
    setCele((c) => ({ ...c, [klucz]: tekst }));
    const g = parseGoal(tekst);
    if (g !== "blad") setValue((v) => ({ ...v, [klucz]: { on: v[klucz]?.on ?? true, goal: g } }));
  }

  function dodaj() {
    const nazwa = szkic.trim().slice(0, 40);
    if (nazwa === "") return;
    setSzkic("");
    ustaw(nazwa.toLowerCase(), true);
  }

  async function zapisz() {
    setSaving(true);
    try {
      const odp = await saveTrackedSports(value);
      if (odp.ok) {
        setZapisane(value);
        setSwiezo(true);
      } else setBlad(odp.errors.form ?? "Nie udało się zapisać. Spróbuj ponownie.");
    } catch {
      setBlad("Nie udało się zapisać. Spróbuj ponownie.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card data-testid="karta-sport">
      <CardHeader>
        <div>
          <CardTitle as="h2">Twój sport</CardTitle>
          <CardDescription>
            Zaznacz, co trenujesz. Od tego zależą kafelki „Ten tydzień” na ekranie Dziś i domyślny filtr w Sporcie.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-0">
        {wiersze.map((w) => {
          const on = value[w.key]?.on ?? false;
          const pokazCel = on && w.key !== "run" && w.key !== "gym";
          return (
            <div key={w.key} className="flex min-h-[52px] items-center gap-3 border-t border-black/[.06] first:border-t-0">
              <Checkbox checked={on} ariaLabel={w.name} onChange={(v) => ustaw(w.key, v)} />
              <span aria-hidden="true" className="size-2.5 flex-none rounded-full" style={{ background: w.color }} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{w.name}</span>
                <span className="block text-xs text-muted-foreground">{w.opis}</span>
              </span>
              {pokazCel && (
                <div className="flex w-[150px] flex-none items-center gap-2 text-[13px] text-muted-foreground">
                  <div className="w-[56px] [&_label]:sr-only">
                    <TextField
                      label={`Cel sesji w tygodniu: ${w.name}`}
                      type="text"
                      inputMode="numeric"
                      className="text-right tabular-nums"
                      value={cele[w.key] ?? ""}
                      aria-invalid={parseGoal(cele[w.key] ?? "") === "blad" ? true : undefined}
                      onChange={(e) => zmienCel(w.key, e.target.value)}
                    />
                  </div>
                  sesje / tydz.
                </div>
              )}
            </div>
          );
        })}
        <div className="flex items-center gap-2 border-t border-black/[.06] pt-3">
          <div className="min-w-0 flex-1 [&_label]:sr-only">
            <TextField
              label="Nazwa własnego sportu"
              placeholder="Np. joga, wspinaczka, pływanie"
              value={szkic}
              onChange={(e) => setSzkic(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  dodaj();
                }
              }}
            />
          </div>
          <Button type="button" variant="secondary" onClick={dodaj}>
            Dodaj sport
          </Button>
        </div>
        {(brakSportu || celeBlad) && (
          <p role="alert" className="m-0 mt-2 text-xs text-destructive-foreground">
            {brakSportu ? BRAK_SPORTU : "Cel sesji to liczba 1–14."}
          </p>
        )}
      </CardContent>
      <CardFooter
        message={message}
        texts={{
          idle: "Zmiany odświeżą kafelki na ekranie Dziś.",
          dirty: "Masz niezapisane zmiany.",
          saved: "Zapisano. Kafelki na ekranie Dziś są zaktualizowane.",
        }}
        formError={blad}
        dirty={dirty}
        canSave={dirty && !brakSportu && !celeBlad}
        saving={saving}
        onReset={() => {
          setValue(zapisane);
          setCele(Object.fromEntries(Object.entries(zapisane).map(([k, w]) => [k, w.goal === null ? "" : String(w.goal)])));
          setBlad(undefined);
        }}
        onSave={zapisz}
      />
    </Card>
  );
}
