"use client";

// Okno „Zapisz wynik” / „Oznacz jako zrobiony” zaplanowanego biegu w dwóch krokach (CMSport LG): plan obok wyniku,
// potem trudność i samopoczucie. Data i godzina zostają z planu.
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CHIP } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/lib/action-result";
import { saveRun } from "./actions";
import { runKcal } from "./kcal";
import type { SportData } from "./load-sport";
import {
  DISTANCE_ERROR,
  FEELINGS,
  formatDuration,
  formatKm,
  formatPace,
  hhmm,
  isRunKm,
  parseDuration,
  parseKm,
  weekStats,
  type Feeling,
  type SportItem,
} from "./model";
import { weekStartOf } from "./overview-model";
import { undoSession } from "./session-actions";
import { FERR, LBL, POLE, useSave, useUndoToast } from "./sport-dialog";
import { HowFields, POLE_JEDNOSTKA, StepDialog, WeekAfter, WYL } from "./steps";
import { shortDay, formatNumber } from "./week-model";

const WIERSZ = "grid grid-cols-[90px_110px_1fr] items-center gap-3 border-t border-[#f4f4f5] px-3 py-2 first:border-t-0";
const tekst = (n: number) => String(n).replace(".", ",");

// „Cofnij” wyniku: bieg wraca do planu `item`, a potem dostaje dokładny termin i pominięcie sprzed wyniku
export async function undoRunResult(item: SportItem): Promise<ActionResult> {
  const id = item.sessionId ?? "";
  const w = await saveRun({
    id,
    kind: item.runKind ?? "easy",
    date: item.date,
    start: hhmm(item.startMin),
    distanceKm: item.distanceKm,
    durationS: null,
    difficulty: item.difficulty,
    note: item.note ?? "",
    showInCalendar: item.showInCalendar,
    plannedMin: item.endLocal !== null ? item.durationMin : null,
    feeling: item.feeling,
  });
  if (!w.ok) return w;
  return undoSession(id, {
    startLocal: item.startLocal ?? `${item.date}T${hhmm(item.startMin)}:00`,
    endLocal: item.endLocal,
    showInCalendar: item.showInCalendar,
    skippedAt: item.skippedAt ?? null,
    skipReason: item.skipReason,
  });
}

export function RunResultDialog({
  item,
  mode,
  data,
  flush,
  onSaved,
  onClose,
}: {
  item: SportItem;
  mode: "save" | "done";
  data: SportData;
  // Odroczone usunięcia idą przed zapisem; false = nie udały się (komunikat już był)
  flush?: () => Promise<boolean>;
  // Po udanym zapisie (przed onClose)
  onSaved?: () => void;
  onClose: () => void;
}) {
  const { profile } = data;
  const planKm = item.distanceKm;
  // Starszy plan bez końca nie ma czasu ani tempa
  const planS = item.endLocal !== null ? item.durationMin * 60 : null;
  const planTempo = planKm && planS ? planS / planKm : null;

  const [krok, setKrok] = useState(1);
  const [dystans, setDystans] = useState(planKm !== null ? tekst(planKm) : "");
  const [czas, setCzas] = useState(planS !== null ? formatDuration(planS) : "");
  const [trudnosc, setTrudnosc] = useState<number | null>(null);
  const [samopoczucie, setSamopoczucie] = useState<Feeling | null>(item.feeling);
  const [notatka, setNotatka] = useState(item.note ?? "");
  const [proba, setProba] = useState(false);
  const [blad, setBlad] = useState("");
  const { pending, save: wyslij } = useSave(flush);
  const undoToast = useUndoToast();

  const km = parseKm(dystans);
  const sekundy = parseDuration(czas);
  // Niezmieniony dystans planu przechodzi także spoza zakresu okna
  const dobryKm = isRunKm(km) || (km !== null && km === planKm) ? km : null;
  const zlyDystans = dobryKm === null && dystans.trim() !== "";
  const zlyCzas = !sekundy && czas.trim() !== "";
  const bladPol = zlyDystans ? DISTANCE_ERROR : zlyCzas ? "Czas wpisz jako mm:ss albo g:mm:ss, np. 57:20." : "";
  const wynik = dobryKm && sekundy ? { km: dobryKm, s: sekundy, tempo: sekundy / dobryKm } : null;
  const roznica = wynik && planTempo !== null ? Math.round(wynik.tempo - planTempo) : null;

  const kcal = wynik && runKcal(wynik.km, profile.weightKg);
  const tydzien = weekStartOf(data.today, profile.weekStart);
  const tydzienKm = weekStartOf(item.date, profile.weekStart) === tydzien ? weekStats(data.items, tydzien).km + (wynik?.km ?? 0) : null;

  function skroc() {
    const pelny = planKm ?? km;
    if (!pelny) return;
    setDystans(tekst(Math.round(pelny * 80) / 100));
    // Czas z planu skraca się razem z trasą; wpisany przez użytkownika zostaje
    if (planS !== null && sekundy === planS) setCzas(formatDuration(Math.round(planS * 0.8)));
  }

  async function zapisz() {
    setProba(true);
    const id = item.sessionId;
    if (!wynik || !id || trudnosc === null) return;
    setBlad("");
    const w = await wyslij(() =>
      saveRun({
        id,
        kind: item.runKind ?? "easy",
        date: item.date,
        start: hhmm(item.startMin),
        distanceKm: wynik.km,
        durationS: wynik.s,
        difficulty: trudnosc,
        note: notatka,
        showInCalendar: item.showInCalendar,
        plannedMin: null,
        feeling: samopoczucie,
      }),
    );
    if (!w) return;
    if (!w.ok) return setBlad(w.message);
    undoToast(
      `${mode === "done" ? `Zrobione: ${item.title}` : "Zapisano bieg"} · ${formatNumber(wynik.km)} km · ${formatPace(wynik.tempo)} /km`,
      () => undoRunResult(item),
    );
    onSaved?.();
    onClose();
  }

  return (
    <StepDialog
      kick={mode === "done" ? "oznacz jako zrobiony" : "zapisz wynik"}
      step={krok}
      of={2}
      title={krok === 1 ? "Jaki wynik?" : "Jak było?"}
      sub={krok === 1 ? `${item.title} · plan: ${shortDay(item.date)}, ${hhmm(item.startMin)}${planTempo !== null ? `, tempo ${formatPace(planTempo)}` : ""}` : undefined}
      crumbs={krok === 2 && wynik ? [`${formatNumber(wynik.km)} km · ${formatDuration(wynik.s)}`] : []}
      error={blad}
      pending={pending}
      onStep={(n) => {
        setKrok(n);
        setBlad("");
      }}
      onClose={onClose}
      actions={
        krok === 1 ? (
          <Button className={cn("px-4", WYL)} aria-disabled={!wynik} onClick={() => wynik && setKrok(2)}>
            Dalej
          </Button>
        ) : (
          <Button className={cn("px-4", WYL)} aria-disabled={trudnosc === null} disabled={pending} onClick={() => void zapisz()}>
            {mode === "done" ? "Oznacz jako zrobiony" : "Zapisz wynik"}
          </Button>
        )
      }
    >
      {krok === 1 ? (
        <>
          <div role="table" aria-label="Plan i wynik" className="flex flex-none flex-col overflow-hidden rounded-[12px] border border-[#f0f0f2]">
            <div role="row" className={cn(WIERSZ, "bg-[#fafafa] text-xs leading-4 font-medium text-muted-foreground")}>
              <span role="columnheader" />
              <span role="columnheader">Plan</span>
              <span role="columnheader">Wynik</span>
            </div>
            <div role="row" className={WIERSZ}>
              <span role="rowheader" className={LBL}>Dystans</span>
              <span role="cell" className="font-mono text-muted-foreground tabular-nums">{planKm !== null ? `${formatKm(planKm)} km` : "—"}</span>
              <span role="cell" className="relative block">
                <Input
                  className={cn(POLE, "pr-9")}
                  inputMode="decimal"
                  autoComplete="off"
                  aria-label="Dystans w kilometrach"
                  value={dystans}
                  aria-invalid={zlyDystans}
                  onChange={(e) => setDystans(e.target.value)}
                />
                <i aria-hidden="true" className={POLE_JEDNOSTKA}>
                  km
                </i>
              </span>
            </div>
            <div role="row" className={WIERSZ}>
              <span role="rowheader" className={LBL}>Czas</span>
              <span role="cell" className="font-mono text-muted-foreground tabular-nums">{planS !== null ? formatDuration(planS) : "—"}</span>
              <span role="cell">
                <Input className={POLE} autoComplete="off" aria-label="Czas biegu" placeholder="mm:ss" value={czas} aria-invalid={zlyCzas} onChange={(e) => setCzas(e.target.value)} />
              </span>
            </div>
            <div role="row" className={cn(WIERSZ, "min-h-[51px]")}>
              <span role="rowheader" className={LBL}>Tempo</span>
              <span role="cell" className="font-mono text-muted-foreground tabular-nums">{planTempo !== null ? `${formatPace(planTempo)} /km` : "—"}</span>
              <span role="cell" className="flex items-center gap-2">
                <b className="font-mono text-[15px] font-semibold tabular-nums">{wynik ? `${formatPace(wynik.tempo)} /km` : "—"}</b>
                {roznica !== null && (
                  <span
                    className={cn(
                      "inline-flex h-5 items-center rounded-[6px] px-1.5 text-xs font-medium",
                      roznica === 0 ? "bg-[#fdf6dc] text-[#7a5a06]" : roznica < 0 ? "bg-[#ecf5ee] text-[#2f5239]" : "bg-[#fdecec] text-[#b42318]",
                    )}
                  >
                    {roznica === 0 ? "jak w planie" : roznica < 0 ? `szybciej o ${-roznica} s` : `wolniej o ${roznica} s`}
                  </span>
                )}
              </span>
            </div>
          </div>
          {bladPol && (
            <p role="alert" className={FERR}>
              {bladPol}
            </p>
          )}
          <div className="flex flex-none flex-wrap gap-1.5">
            {planKm !== null && (
              <Button
                variant="outline"
                className={CHIP}
                onClick={() => {
                  setDystans(tekst(planKm));
                  if (planS !== null) setCzas(formatDuration(planS));
                }}
              >
                Zgodnie z planem
              </Button>
            )}
            <Button variant="outline" className={CHIP} onClick={skroc}>
              Krótsza trasa
            </Button>
          </div>
        </>
      ) : (
        <HowFields
          difficulty={trudnosc}
          onDifficulty={setTrudnosc}
          missing={proba}
          note={notatka}
          onNote={setNotatka}
          placeholder="trasa, pogoda, co poszło dobrze"
          footer={
            <WeekAfter
              km={tydzienKm}
              goal={profile.kmGoalOn && profile.weeklyKmGoal > 0 ? profile.weeklyKmGoal : null}
              kcal={kcal !== null ? `≈ ${kcal} kcal` : ""}
            />
          }
        >
          <span className={cn(LBL, "mt-2")}>Samopoczucie</span>
          <ToggleGroup
            type="single"
            aria-label="Samopoczucie"
            value={samopoczucie ?? ""}
            // Drugi klik odznacza
            onValueChange={(v) => setSamopoczucie((v || null) as Feeling | null)}
            spacing={1.5}
            className="flex-none flex-wrap"
          >
            {(Object.keys(FEELINGS) as Feeling[]).map((f) => (
              <ToggleGroupItem key={f} value={f} className={CHIP}>
                {FEELINGS[f]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </HowFields>
      )}
    </StepDialog>
  );
}
