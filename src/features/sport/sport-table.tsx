"use client";

// Lista karty „Treningi” (CMSport, `.tbl.fx`): pasek zaznaczonych, tabela ze zmienną szerokością kolumn
// (przeciąganie krawędzi, dwuklik = domyślna, ←/→ o 10 px), pusty stan i stopka.
import { useState, type PointerEvent as ReactPointerEvent } from "react";
import Link from "next/link";
import { SquareArrowOutUpRight, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { IsoDate } from "@/components/controls/calendar-math";
import { cn } from "@/lib/utils";
import { kolorWysilku, PILL, STAN } from "./item-popover";
import { formatDuration, formatKm, formatPace, formatVolume, plPlural, sessionVolume, type SportItem } from "./model";
import type { Dane } from "./overview-model";
import { BTN_S, treningi } from "./sport-filters";
import { SportIcon } from "./sport-icon";
import { dzienKropka, gymSetCount, runningInfo, sportStatus } from "./sport-table-model";

// Szerokości kolumn z makiety: ☐, Trening, Data, Wynik, Czas, Wysiłek, Stan, akcje
const SZER = [40, 314, 118, 172, 86, 134, 162, 100];
const MIN = [40, 170, 90, 110, 70, 100, 110, 100];
const KOLUMNY = ["", "Trening", "Data", "Wynik", "Czas", "Wysiłek", "Stan", ""];
const TD = "overflow-hidden border-b border-[#f4f4f5] px-3 py-2.5 align-middle text-ellipsis whitespace-nowrap";
const CHECK = "size-4 rounded-[4px] border-[1.5px] border-[#c4c4cc] bg-white shadow-none data-[state=checked]:border-[#18181b] data-[state=checked]:bg-[#18181b] data-[state=indeterminate]:border-[#18181b] data-[state=indeterminate]:bg-[#18181b] data-[state=indeterminate]:text-white";
const IKONA = "size-[30px] rounded-[8px] p-0 text-[#52525b] hover:bg-[#f4f4f5]";

// Wynik wiersza: bieg „12,0 km · 5:51 /km” (plan „plan 10 km”), siłownia „13 serii · 4 322,5 kg”, inny „≈ 655 kcal”
function wynik(i: SportItem, dane: Dane, zrobiony: boolean): string {
  if (i.kind === "run") {
    if (i.distanceKm === null) return "—";
    if (i.planned) return `plan ${String(i.distanceKm).replace(".", ",")} km`;
    return `${formatKm(i.distanceKm)} km${i.durationS && i.distanceKm ? ` · ${formatPace(i.durationS / i.distanceKm)} /km` : ""}`;
  }
  if (i.kind === "gym") {
    const n = gymSetCount(i, dane);
    const serie = dane.setsHistory.find((x) => x.sessionId === i.sessionId)?.sets ?? [];
    const zMasaCiala = new Set(dane.exercises.filter((e) => e.bodyweight).map((e) => e.id));
    const czesci = [
      n > 0 ? plPlural(n, "seria", "serie", "serii") : null,
      zrobiony && serie.length > 0 ? `${formatVolume(sessionVolume(serie, zMasaCiala, dane.profile.weightKg))} kg` : null,
    ].filter(Boolean);
    return czesci.length > 0 ? czesci.join(" · ") : "—";
  }
  return i.kcal !== null ? `≈ ${i.kcal} kcal` : "—";
}

export function SportTable({
  items,
  dane,
  today,
  nowMin,
  recordKeys,
  footer,
  selected,
  onSelect,
  onOpen,
  onDelete,
  onClear,
}: {
  items: SportItem[];
  dane: Dane;
  today: IsoDate;
  nowMin: number;
  recordKeys: Set<string>;
  // Dopisek stopki po liczbie treningów, np. „ · listopad 2026”
  footer: string;
  selected: Set<string>;
  onSelect: (s: Set<string>) => void;
  onOpen: (i: SportItem) => void;
  onDelete: (items: SportItem[]) => void;
  // „Wyczyść filtry” w pustym stanie
  onClear: () => void;
}) {
  const [szer, setSzer] = useState(SZER);
  const [ciagnie, setCiagnie] = useState<number | null>(null);
  const ustaw = (k: number, w: number) =>
    setSzer((s) => s.map((x, j) => (j === k ? Math.max(MIN[k], Math.min(600, Math.round(w))) : x)));

  // Przeciąganie krawędzi nagłówka: szerokość = początkowa + przesunięcie wskaźnika
  function ciagnij(k: number, e: ReactPointerEvent) {
    if (e.button > 0) return;
    e.preventDefault();
    const x0 = e.clientX;
    const w0 = szer[k];
    setCiagnie(k);
    const ruch = (ev: PointerEvent) => ustaw(k, w0 + ev.clientX - x0);
    const koniec = () => {
      setCiagnie(null);
      window.removeEventListener("pointermove", ruch);
      window.removeEventListener("pointerup", koniec);
    };
    window.addEventListener("pointermove", ruch);
    window.addEventListener("pointerup", koniec);
  }

  const ileZaznaczonych = items.filter((i) => selected.has(i.key)).length;
  const zmienione = szer.some((w, j) => w !== SZER[j]);

  return (
    <>
      {ileZaznaczonych > 0 && (
        <div className="flex items-center gap-2 border-b border-[#e7efe9] bg-[#f6faf7] px-4 py-2">
          <b className="mr-auto text-[13px] font-medium tabular-nums">{`${ileZaznaczonych} ${ileZaznaczonych === 1 ? "zaznaczony" : "zaznaczone"}`}</b>
          <Button variant="outline" className={BTN_S} onClick={() => onSelect(new Set())}>
            Odznacz
          </Button>
          <Button
            variant="outline"
            className={cn(BTN_S, "text-[#b42318] hover:text-[#b42318]")}
            onClick={() => {
              onDelete(items.filter((i) => selected.has(i.key)));
              onSelect(new Set());
            }}
          >
            Usuń zaznaczone
          </Button>
        </div>
      )}
      {/* Tło nagłówka na całą szerokość karty, także obok węższej tabeli (.tw:has(.tbl.fx)) */}
      <div className="overflow-x-auto bg-[linear-gradient(#fafafa,#fafafa)_0_0/100%_38px_no-repeat,linear-gradient(#f0f0f2,#f0f0f2)_0_38px/100%_1px_no-repeat]">
        <table
          className={cn("table-fixed border-collapse text-[13px]", ciagnie !== null && "cursor-col-resize select-none")}
          style={{ width: szer.reduce((a, b) => a + b, 0) }}
        >
          <thead>
            <tr>
              {KOLUMNY.map((k, j) => (
                <th
                  key={j}
                  style={{ width: szer[j] }}
                  className={cn(
                    "relative h-[38px] border-b border-[#f0f0f2] bg-[#fafafa] px-3 text-left text-xs font-medium whitespace-nowrap text-[#71717a]",
                    j === 0 && "pr-0",
                    (j === 4 || j === 7) && "text-right",
                  )}
                >
                  {j === 0 ? (
                    <Checkbox
                      aria-label="Zaznacz wszystkie widoczne"
                      className={CHECK}
                      checked={items.length > 0 && ileZaznaczonych === items.length ? true : ileZaznaczonych > 0 ? "indeterminate" : false}
                      onCheckedChange={() => onSelect(ileZaznaczonych === items.length ? new Set() : new Set(items.map((i) => i.key)))}
                    />
                  ) : j === 7 ? (
                    <span className="sr-only">Akcje</span>
                  ) : (
                    k
                  )}
                  {j > 0 && j < 7 && (
                    <span
                      role="separator"
                      aria-orientation="vertical"
                      tabIndex={0}
                      aria-label={`Zmień szerokość kolumny ${k}`}
                      aria-valuenow={szer[j]}
                      aria-valuemin={MIN[j]}
                      aria-valuemax={600}
                      title="Przeciągnij, żeby zmienić szerokość · dwuklik przywraca domyślną"
                      onPointerDown={(e) => ciagnij(j, e)}
                      onDoubleClick={() => ustaw(j, SZER[j])}
                      onKeyDown={(e) => {
                        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                        e.preventDefault();
                        ustaw(j, szer[j] + (e.key === "ArrowRight" ? 10 : -10));
                      }}
                      className={cn(
                        "group/rz absolute top-1.5 -right-[5px] bottom-1.5 z-[2] w-2.5 cursor-col-resize touch-none outline-none",
                        "after:absolute after:top-0 after:bottom-0 after:left-1 after:w-0.5 after:rounded-[2px] after:bg-[#e4e4e7] after:transition-colors after:content-['']",
                        "hover:after:bg-[#3f7350] focus-visible:after:bg-[#3f7350]",
                        ciagnie === j && "after:bg-[#3f7350]",
                      )}
                    />
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((i) => {
              const stan = sportStatus(i, today, nowMin);
              const on = selected.has(i.key);
              const trwa = stan === "in_progress";
              const notatka = i.note?.trim();
              return (
                <tr
                  key={i.key}
                  aria-selected={on}
                  className={cn(
                    "group transition-colors duration-100 last:[&>td]:border-b-0 hover:bg-[#fafafa]",
                    trwa && "bg-[#fbfdfb] shadow-[inset_3px_0_0_#3f7350]",
                    on && "bg-[#f6faf7] hover:bg-[#f6faf7]",
                  )}
                >
                  <td className={cn(TD, "pr-0")}>
                    <Checkbox
                      aria-label={`Zaznacz: ${i.title}, ${i.date.slice(8, 10)}.${i.date.slice(5, 7)}`}
                      className={CHECK}
                      checked={on}
                      onCheckedChange={() => {
                        const nowe = new Set(selected);
                        if (!nowe.delete(i.key)) nowe.add(i.key);
                        onSelect(nowe);
                      }}
                    />
                  </td>
                  <td className={TD}>
                    <span className="flex max-w-full min-w-0 items-center gap-2.5">
                      <SportIcon kind={i.kind} color={i.color} size={14} className="size-7" />
                      <span className="min-w-0">
                        <span className="flex min-w-0 items-center gap-2">
                          <b className="truncate font-medium">{i.title}</b>
                          {recordKeys.has(i.key) && <span className={cn(PILL, "h-5 flex-none bg-[#fdf4d7] text-[#7a5a06]")}>rekord</span>}
                        </span>
                        {notatka && <span className="block truncate text-xs text-[#52525b]">{notatka}</span>}
                      </span>
                    </span>
                  </td>
                  <td className={cn(TD, "tabular-nums")}>{dzienKropka(i.date)}</td>
                  <td className={cn(TD, "tabular-nums")}>{wynik(i, dane, stan === "done")}</td>
                  <td className={cn(TD, "text-right tabular-nums")}>
                    {stan === "done" ? formatDuration(i.durationS ?? i.durationMin * 60) : "—"}
                  </td>
                  <td className={TD}>
                    <span
                      className="inline-flex items-center gap-2"
                      aria-label={i.difficulty !== null ? `Wysiłek ${i.difficulty} na 10` : "Bez oceny wysiłku"}
                    >
                      <span aria-hidden="true" className="h-1.5 w-14 overflow-hidden rounded-full bg-[#f0f0f2]">
                        {i.difficulty !== null && (
                          <i className="block h-full rounded-full" style={{ width: `${i.difficulty * 10}%`, background: kolorWysilku(i.difficulty) }} />
                        )}
                      </span>
                      <span className="text-xs text-[#52525b] tabular-nums">{i.difficulty !== null ? `${i.difficulty}/10` : "—"}</span>
                    </span>
                  </td>
                  <td className={TD}>
                    <span className={cn(PILL, STAN[stan].c)}>
                      {trwa ? (
                        <span
                          aria-hidden="true"
                          className="relative mr-0.5 size-1.5 flex-none rounded-full bg-[#3f7350] after:absolute after:-inset-1 after:rounded-full after:border-2 after:border-[#3f7350] after:opacity-35 motion-safe:after:animate-[rh-pulse_1.8s_cubic-bezier(.16,1,.3,1)_infinite]"
                        />
                      ) : (
                        <i aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                      )}
                      {trwa ? `Trwa, ${runningInfo(i, nowMin).until}` : STAN[stan].t}
                    </span>
                  </td>
                  <td className={cn(TD, "text-right")}>
                    <span className="inline-flex gap-0.5 opacity-60 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                      {i.kind === "gym" && i.sessionId ? (
                        <Button asChild variant="ghost" className={IKONA} title="Otwórz">
                          <Link href={`/sport/trening/${i.sessionId}`} aria-label={`Otwórz: ${i.title}`}>
                            <SquareArrowOutUpRight size={14} aria-hidden="true" />
                          </Link>
                        </Button>
                      ) : (
                        <Button variant="ghost" className={IKONA} title="Otwórz" aria-label={`Otwórz: ${i.title}`} onClick={() => onOpen(i)}>
                          <SquareArrowOutUpRight size={14} aria-hidden="true" />
                        </Button>
                      )}
                      <Button variant="ghost" className={IKONA} title="Usuń" aria-label={`Usuń: ${i.title}`} onClick={() => onDelete([i])}>
                        <Trash2 size={14} aria-hidden="true" />
                      </Button>
                    </span>
                  </td>
                </tr>
              );
            })}
            {items.length === 0 && (
              <tr>
                <td colSpan={8}>
                  <div className="flex flex-col items-center gap-1.5 py-7">
                    <b className="font-semibold">Brak treningów dla tych filtrów</b>
                    <span className="text-xs text-[#52525b]">Zmień rodzaj, wyszukiwanie albo filtry.</span>
                    <Button variant="outline" className={BTN_S} onClick={onClear}>
                      Wyczyść filtry
                    </Button>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap justify-between gap-2 border-t border-[#f0f0f2] px-4 py-2.5 text-xs text-[#52525b] tabular-nums">
        <span>{`${treningi(items.length)} w historii${footer}`}</span>
        <span className="inline-flex items-center gap-2.5">
          {zmienione && (
            <Button variant="ghost" className={cn(BTN_S, "border-transparent bg-transparent")} onClick={() => setSzer(SZER)}>
              Przywróć szerokości kolumn
            </Button>
          )}
          <span>Przeciągnij krawędź nagłówka, żeby zmienić szerokość kolumny.</span>
        </span>
      </div>
    </>
  );
}
