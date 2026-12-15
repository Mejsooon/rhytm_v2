"use client";

// Widok Tablica (CMPageBoard .brd): kolumna na każdą opcję Statusu albo Wyboru. Kartę przenosi przycisk „→” albo przeciągnięcie.
import { useLayoutEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { boardField, boardLanes, cardOf, cellText, linkField, optionTone, rowTitle, type BoardLane, type PageRow, type PageTree } from "../page-model";
import type { PageStore } from "../use-page-store";
import { idKarty, NA_RAZ, NAZWA } from "./cards-view";

// Przy większej liczbie kolumn karta pokazuje tyle przycisków „→”, resztę odsłania „…”
const PRZYCISKI = 4;
const PRZYCISK = "h-8 max-w-full rounded-[6px] border-black/10 px-2.5 text-[12.5px] font-normal text-[#52525b]";
const idKolumny = (fieldId: string, laneId: string) => `kolumna-${fieldId}-${laneId}`;

export function BoardView({ store, tree, onOpen }: { store: PageStore; tree: PageTree; onOpen: (id: string) => void }) {
  const { fields, readOnly } = store;
  const pole = boardField(fields);
  const link = linkField(fields);
  const lanes = boardLanes(fields, tree);

  const [przeciagana, setPrzeciagana] = useState<{ row: PageRow; z: string } | null>(null);
  const [nad, setNad] = useState<string | null>(null);
  const [rozwinieta, setRozwinieta] = useState<string | null>(null);
  // Ostatnio przeniesiona karta jest widoczna także poza limitem kolumny
  const [przeniesiona, setPrzeniesiona] = useState<string | null>(null);
  // Karty dołożone w kolumnie przez „Pokaż więcej”
  const [dolozone, setDolozone] = useState<Record<string, number>>({});
  const limit = (laneId: string) => Math.ceil(NA_RAZ / lanes.length) + (dolozone[laneId] ?? 0);

  // Karta montuje się w nowej kolumnie od nowa, więc fokus trzeba jej oddać; gdy schował ją filtr, dostaje go kolumna
  const fokus = useRef<{ id: string; z: string | null; kolumna: string; mysz: boolean } | null>(null);
  useLayoutEffect(() => {
    const f = fokus.current;
    if (!f || !pole || lanes.some((l) => l.id === f.z && l.rows.some((r) => r.id === f.id))) return;
    fokus.current = null;
    (document.getElementById(idKarty(f.id)) ?? document.getElementById(idKolumny(pole.id, f.kolumna)))?.focus({ preventScroll: f.mysz });
  });

  if (!pole) return null;

  function przenies(row: PageRow, z: string, lane: BoardLane, mysz: boolean) {
    fokus.current = { id: row.id, z, kolumna: lane.id, mysz };
    setPrzeniesiona(row.id);
    setRozwinieta(null);
    void store.setCells([row.id], pole!.id, lane.id || null, `Przeniesiono „${rowTitle(row, fields)}” do: ${lane.label}`).then((ok) => {
      // Nieudany zapis odsyła kartę z powrotem
      if (!ok && document.activeElement === document.body) document.getElementById(idKarty(row.id))?.focus({ preventScroll: mysz });
    });
  }
  function koniec() {
    setPrzeciagana(null);
    setNad(null);
  }

  return (
    <div className="grid items-start gap-3 overflow-x-auto px-6 pt-4 pb-5" style={{ gridTemplateColumns: `repeat(${lanes.length}, minmax(240px, 1fr))` }}>
      {lanes.map((lane) => {
        const ile = limit(lane.id);
        const karty = lane.rows.filter((r, i) => i < ile || r.id === przeniesiona);
        const inne = lanes.filter((l) => l !== lane);
        return (
          <section
            key={lane.id}
            id={idKolumny(pole.id, lane.id)}
            tabIndex={-1}
            aria-label={lane.label}
            // Tylko nasze karty: plik upuszczony z pulpitu nie jest przyjmowany
            onDragOver={(e) => {
              if (!przeciagana) return;
              e.preventDefault();
              setNad(lane.id);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setNad(null);
            }}
            onDrop={(e) => {
              if (!przeciagana) return;
              e.preventDefault();
              koniec();
              if (przeciagana.z !== lane.id) przenies(przeciagana.row, przeciagana.z, lane, true);
            }}
            className={cn(
              "flex min-w-0 flex-col gap-2 rounded-[8px] border border-black/[.07] bg-[#fafafa] p-2 transition-colors duration-150 outline-none focus-visible:shadow-focus",
              nad === lane.id && "border-[#3f7350] bg-[#eef5f0]",
            )}
          >
            <header className="flex min-w-0 items-center gap-2 px-1.5 pt-1.5 pb-1 font-mono text-[11px] leading-5">
              <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: optionTone(lane.option?.color ?? "").dot }} />
              <b title={lane.label} className="truncate font-medium tracking-[.07em] text-[#18181b] uppercase">
                {lane.label}
              </b>
              <span className="ml-auto text-[#6b6b73]">{lane.rows.length}</span>
            </header>
            {karty.map((row) => {
              const k = cardOf(row, fields, tree.rows);
              const sub = k.url && link ? cellText(k.url, link) : k.sub;
              const wszystkie = rozwinieta === row.id;
              return (
                <article
                  key={row.id}
                  data-wiersz={row.id}
                  draggable={!readOnly}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", k.title);
                    setPrzeciagana({ row, z: lane.id });
                  }}
                  onDragEnd={koniec}
                  className={cn(
                    "flex min-w-0 animate-[rh-mnin_.25s_cubic-bezier(.16,1,.3,1)_backwards] flex-col items-start gap-1 rounded-[6px] border border-black/[.07] bg-white p-3",
                    !readOnly && "cursor-grab",
                    przeciagana?.row.id === row.id && "opacity-40",
                  )}
                >
                  <button type="button" data-fokus="" id={idKarty(row.id)} title={k.title} onClick={() => onOpen(row.id)} className={cn(NAZWA, "-my-0.5")}>
                    {k.title}
                  </button>
                  {sub && (
                    <span title={sub} className="max-w-full truncate font-mono text-[11.5px] leading-5 text-[#6b6b73]">
                      {sub}
                    </span>
                  )}
                  {k.rating && (
                    <span className="inline-flex items-center gap-1.5 font-mono text-[11.5px] leading-5 text-[#52525b]">
                      <i aria-hidden="true" className="size-2 rounded-[2px] bg-[#d0882a]" />
                      {k.rating}
                    </span>
                  )}
                  {!readOnly && inne.length > 0 && (
                    <div className="mt-1.5 flex max-w-full flex-wrap gap-1">
                      {(wszystkie ? inne : inne.slice(0, PRZYCISKI)).map((l) => (
                        <Button
                          key={l.id}
                          variant="outline"
                          size="sm"
                          aria-label={`Przenieś „${k.title}” do: ${l.label}`}
                          // detail 0 = klawiatura: wtedy ekran przewija się do karty
                          onClick={(e) => przenies(row, lane.id, l, e.detail > 0)}
                          className={PRZYCISK}
                        >
                          <span className="truncate">→ {l.label}</span>
                        </Button>
                      ))}
                      {inne.length > PRZYCISKI && (
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={`Wszystkie kolumny dla „${k.title}”`}
                          aria-expanded={wszystkie}
                          onClick={() => setRozwinieta(wszystkie ? null : row.id)}
                          className={PRZYCISK}
                        >
                          {wszystkie ? "Mniej" : `… ${inne.length - PRZYCISKI}`}
                        </Button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
            {karty.length === 0 && <span className="px-1.5 py-3 text-center font-mono text-[11px] text-[#6b6b73]">pusto</span>}
            {lane.rows.length > karty.length && (
              <Button
                variant="outline"
                size="sm"
                aria-label={`Pokaż więcej: ${lane.label}`}
                onClick={() => {
                  // Przycisk może zniknąć, więc fokus przejmuje pierwsza dołożona karta
                  fokus.current = { id: lane.rows.find((r) => !karty.includes(r))!.id, z: null, kolumna: lane.id, mysz: true };
                  setDolozone({ ...dolozone, [lane.id]: (dolozone[lane.id] ?? 0) + NA_RAZ });
                }}
              >
                Pokaż więcej ({lane.rows.length - karty.length})
              </Button>
            )}
          </section>
        );
      })}
    </div>
  );
}
