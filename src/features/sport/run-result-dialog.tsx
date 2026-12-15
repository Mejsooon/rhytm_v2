"use client";

// Okno „Zapisz wynik” / „Oznacz jako zrobiony” zaplanowanego biegu (CMRunResult): plan obok wyniku, trudność
// i samopoczucie. Data i godzina zostają z planu.
import { useState } from "react";
import { Info } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CHIP } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/lib/action-result";
import { saveRun, type RunInput } from "./actions";
import { runKcal } from "./kcal";
import type { SportData } from "./load-sport";
import {
  BLAD_DYSTANSU,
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
import { FERR, FLD, LBL, POLE, RpeScale, SportDialog, trudnoscSlownie, useSave, useUndoToast } from "./sport-dialog";
import { dataKrotko, liczba } from "./week-model";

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

  const [dystans, setDystans] = useState(planKm !== null ? tekst(planKm) : "");
  const [czas, setCzas] = useState(planS !== null ? formatDuration(planS) : "");
  const [trudnosc, setTrudnosc] = useState<number | null>(item.difficulty);
  const [samopoczucie, setSamopoczucie] = useState<Feeling | null>(item.feeling);
  const [notatka, setNotatka] = useState(item.note ?? "");
  const [zmienione, setZmienione] = useState(false);
  const [proba, setProba] = useState(false);
  const [zSerwera, setZSerwera] = useState<{ field?: keyof RunInput; message: string } | null>(null);
  const { pending, zapisz: wyslij } = useSave(flush);
  const undoToast = useUndoToast();

  const km = parseKm(dystans);
  const sekundy = parseDuration(czas);
  // Niezmieniony dystans planu przechodzi także spoza zakresu okna
  const dobryKm = isRunKm(km) || (km !== null && km === planKm) ? km : null;
  // Puste pole świeci na czerwono dopiero po próbie zapisu
  const zlyDystans = dobryKm === null && (proba || dystans.trim() !== "");
  const zlyCzas = !sekundy && (proba || czas.trim() !== "");
  const bladPol = zlyDystans
    ? BLAD_DYSTANSU
    : zlyCzas
      ? "Czas wpisz jako mm:ss albo g:mm:ss, np. 57:20."
      : zSerwera?.field
        ? zSerwera.message
        : "";
  const wynik = dobryKm && sekundy ? { km: dobryKm, s: sekundy, tempo: sekundy / dobryKm } : null;
  const roznica = wynik && planTempo !== null ? Math.round(wynik.tempo - planTempo) : null;

  const kcal = wynik && runKcal(wynik.km, profile.weightKg);
  const cel = profile.kmGoalOn && profile.weeklyKmGoal > 0 ? ` / ${liczba(profile.weeklyKmGoal)}` : "";
  const tydzienKm = weekStats(data.items, weekStartOf(item.date, profile.weekStart)).km + (wynik?.km ?? 0);

  function skroc() {
    setZmienione(true);
    setZSerwera(null);
    const pelny = planKm ?? km;
    if (!pelny) return;
    setDystans(tekst(Math.round(pelny * 80) / 100));
    // Czas z planu skraca się razem z trasą; wpisany przez użytkownika zostaje
    if (planS !== null && sekundy === planS) setCzas(formatDuration(Math.round(planS * 0.8)));
  }

  async function zapisz() {
    setProba(true);
    const id = item.sessionId;
    if (!wynik || !id) return;
    setZSerwera(null);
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
    if (!w.ok) return setZSerwera(w);
    undoToast(
      `${mode === "done" ? `Zrobione: ${item.title}` : "Zapisano bieg"} · ${liczba(wynik.km)} km · ${formatPace(wynik.tempo)} /km`,
      () => undoRunResult(item),
    );
    onSaved?.();
    onClose();
  }

  const godziny = `${hhmm(item.startMin)}${planS !== null ? `–${hhmm((item.startMin + item.durationMin) % 1440)}` : ""}`;
  const plan = planKm !== null ? ` · plan: ${liczba(planKm)} km${planTempo !== null ? ` w tempie ${formatPace(planTempo)}` : ""}` : "";
  const napis = mode === "done" ? "Oznacz jako zrobiony" : "Zapisz wynik";

  return (
    <SportDialog
      title={`${napis}: ${item.title}`}
      description={`${dataKrotko(item.date)} · ${godziny}${plan}`}
      mono
      onClose={onClose}
      pending={pending}
      info={
        zSerwera && !zSerwera.field ? (
          <p role="alert" className={cn(FERR, "mr-auto")}>
            {zSerwera.message}
          </p>
        ) : (
          wynik && (
            <span className="mr-auto font-mono text-xs text-muted-foreground tabular-nums">
              {`${kcal !== null ? `≈ ${kcal} kcal · ` : ""}tydzień: ${liczba(tydzienKm)}${cel} km`}
            </span>
          )
        )
      }
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void zapisz()}>
          {napis}
        </Button>
      }
    >
      <div className="mt-3 flex items-start gap-2 rounded-[10px] bg-[#f6faf7] px-3 py-2.5 text-[13px] leading-[18px] text-[#2f5239]">
        <Info aria-hidden="true" className="mt-px size-[15px] flex-none" />
        <span>
          {zmienione
            ? "Tempo i kcal liczymy z Twoich wartości."
            : "Wpisaliśmy wartości z planu. Zmień to, co było inaczej — tempo przeliczy się samo."}
        </span>
      </div>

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
              aria-invalid={zlyDystans || zSerwera?.field === "distanceKm"}
              onChange={(e) => {
                setDystans(e.target.value);
                setZmienione(true);
                setZSerwera(null);
              }}
            />
            <i aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-muted-foreground not-italic">
              km
            </i>
          </span>
        </div>
        <div role="row" className={WIERSZ}>
          <span role="rowheader" className={LBL}>Czas</span>
          <span role="cell" className="font-mono text-muted-foreground tabular-nums">{planS !== null ? formatDuration(planS) : "—"}</span>
          <span role="cell">
            <Input
              className={POLE}
              autoComplete="off"
              aria-label="Czas biegu"
              placeholder="mm:ss"
              value={czas}
              aria-invalid={zlyCzas || zSerwera?.field === "durationS"}
              onChange={(e) => {
                setCzas(e.target.value);
                setZmienione(true);
                setZSerwera(null);
              }}
            />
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
      <div className="flex flex-wrap gap-1.5">
        {planKm !== null && (
          <Button
            variant="outline"
            className={CHIP}
            onClick={() => {
              setDystans(tekst(planKm));
              if (planS !== null) setCzas(formatDuration(planS));
              setZSerwera(null);
            }}
          >
            Zgodnie z planem
          </Button>
        )}
        <Button variant="outline" className={CHIP} onClick={skroc}>
          Skróciłem trasę
        </Button>
      </div>

      <span className={cn(LBL, "mt-1.5")}>
        Jak było? <span className="text-[#52525b]">· {trudnoscSlownie(trudnosc)}</span>
      </span>
      <RpeScale
        value={trudnosc}
        onChange={(n) => {
          setTrudnosc(n);
          setZSerwera(null);
        }}
      />

      <span className={cn(LBL, "mt-1.5")}>Samopoczucie</span>
      <ToggleGroup
        type="single"
        aria-label="Samopoczucie"
        value={samopoczucie ?? ""}
        // Drugi klik odznacza
        onValueChange={(v) => setSamopoczucie((v || null) as Feeling | null)}
        spacing={1.5}
        className="flex-wrap"
      >
        {(Object.keys(FEELINGS) as Feeling[]).map((f) => (
          <ToggleGroupItem key={f} value={f} className={CHIP}>
            {FEELINGS[f]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      <label className={cn(FLD, "mt-1.5")}>
        <span className={LBL}>Notatka po biegu</span>
        <Textarea
          rows={3}
          maxLength={1000}
          placeholder="trasa, pogoda, co poszło dobrze, co poprawić"
          className="min-h-[78px] resize-y rounded-[6px] border-black/10 px-2.5 py-2 text-sm leading-5"
          value={notatka}
          onChange={(e) => {
            setNotatka(e.target.value);
            setZSerwera(null);
          }}
        />
      </label>
    </SportDialog>
  );
}
