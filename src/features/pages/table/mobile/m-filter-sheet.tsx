"use client";

import * as React from "react";
import { X } from "lucide-react";

import { FormDialog, type IsoDate } from "@/components/controls";
import { cn } from "@/lib/utils";
import type { PageField } from "../../fields";
import { rowsForm } from "../../rows-label";
import { visibleRows, type FilterCond } from "../../table-model";
import type { PhoneTableApi } from "../page-table";

// Klasy z MNFilterSheet: .mn-f (sekcja), .mn-lb (etykieta), .mn-ch (chip 36 px), .mn-seg (segment), .mn-bg / .mn-bp
const SEKCJA = "flex min-w-0 flex-col gap-1.5";
const ETYKIETA = "text-sm font-medium";
// Pseudo-elementy poszerzają pole dotyku chipa i segmentu do 44 px
const CHIP =
  "relative inline-flex h-9 flex-none cursor-pointer items-center rounded-full border px-3.5 font-[inherit] text-sm font-medium whitespace-nowrap after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']";
const SEGMENT = "flex gap-0.5 rounded-xl bg-[#f4f4f5] p-[3px]";
const SEGMENT_PRZYCISK =
  "relative h-[34px] flex-1 cursor-pointer rounded-[9px] border-0 bg-transparent font-[inherit] text-sm font-medium whitespace-nowrap text-[#52525b] after:absolute after:inset-x-0 after:-inset-y-[5px] after:content-[''] aria-pressed:bg-white aria-pressed:text-[#18181b] aria-pressed:shadow-[0_1px_2px_rgba(0,0,0,.1),0_0_0_1px_rgba(0,0,0,.04)]";
const PRZYCISK =
  "inline-flex h-[50px] cursor-pointer items-center justify-center rounded-[14px] border-0 px-[18px] font-[inherit] text-base font-semibold whitespace-nowrap disabled:cursor-not-allowed";
const KOLKO =
  "relative grid size-[34px] flex-none cursor-pointer place-items-center rounded-full border border-black/10 bg-white p-0 text-foreground after:absolute after:-inset-[5px] after:content-['']";

const OCENY = [3, 4, 5];
const DNI = 30;

// Arkusz filtra na telefonie (MNFilterSheet.dc.html): sekcje z pól aktywnego widoku — Wybór i Status jako chipy
// (`in`), Ocena jako segment „Dowolna / ★ 3+ / ★ 4+ / ★ 5” (`gte`), Data jako „Kiedykolwiek / W {rok} / Ostatnie
// 30 dni” (`this_year` / `last_days`). Arkusz trzyma szkic; „Pokaż N …” liczy wynik na żywo tą samą logiką co widok
// i zapisuje filtr, „Wyczyść” zapisuje pusty. Warunki, których arkusz nie umie pokazać (np. tekstowe z webu),
// zostają w szkicu nietknięte i liczą się w plakietce.
export function MFilterSheet({
  open,
  api,
  noun,
  today,
  onClose,
}: {
  open: boolean;
  api: Pick<PhoneTableApi, "fields" | "allRows" | "view" | "patchView">;
  // Biernik do „Pokaż N …” w trzech formach (1 / 2–4 / reszta i 0), np. książkę, książki, książek
  noun: readonly [string, string, string];
  today: IsoDate;
  onClose: () => void;
}) {
  const [szkic, setSzkic] = React.useState<FilterCond[]>(api.view.filters);
  const [zapisuje, setZapisuje] = React.useState(false);
  // Każde otwarcie zaczyna od filtra widoku
  const [byloOtwarte, setByloOtwarte] = React.useState(open);
  if (byloOtwarte !== open) {
    setByloOtwarte(open);
    if (open) setSzkic(api.view.filters);
  }

  // Warunek, który ta sekcja pokazuje (i zastępuje); inne warunki tego pola zostają jak są
  const swoj = (f: PageField, c: FilterCond) =>
    c.field_id === f.id &&
    (f.type === "rating"
      ? c.op === "gte" && OCENY.includes(c.value as number)
      : f.type === "date"
        ? c.op === "this_year" || (c.op === "last_days" && c.value === DNI)
        : c.op === "in");

  function ustaw(f: PageField, nowy: FilterCond | null) {
    setSzkic((s) => {
      const i = s.findIndex((c) => swoj(f, c));
      if (i < 0) return nowy ? [...s, nowy] : s;
      return nowy ? s.map((c, j) => (j === i ? nowy : c)) : s.filter((_, j) => j !== i);
    });
  }

  async function zapisz(filters: FilterCond[]) {
    if (zapisuje) return;
    setZapisuje(true);
    try {
      if (await api.patchView({ filters })) onClose();
    } finally {
      setZapisuje(false);
    }
  }

  const wynik = visibleRows(api.fields, api.allRows, { filters: szkic, sort: [] }, null, today).length;
  const forma = rowsForm(szkic.length);
  const formaWyniku = rowsForm(wynik);

  const segment = (f: PageField, opcje: { etykieta: string; warunek: FilterCond | null }[], obecny?: FilterCond) => (
    <div role="group" aria-label={f.name} className={SEGMENT}>
      {opcje.map((o) => (
        <button
          key={o.etykieta}
          type="button"
          // „Dowolna” / „Kiedykolwiek” tylko bez żadnego warunku na tym polu (obcy, np. gte 2 z webu, też się liczy)
          aria-pressed={
            o.warunek === null
              ? !szkic.some((c) => c.field_id === f.id)
              : obecny?.op === o.warunek.op && obecny.value === o.warunek.value
          }
          onClick={() => ustaw(f, o.warunek)}
          className={SEGMENT_PRZYCISK}
        >
          {o.etykieta}
        </button>
      ))}
    </div>
  );

  return (
    <FormDialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title="Filtr"
      titleClassName="max-[799px]:text-[19px] max-[799px]:font-bold"
      phoneClose={false}
      headerAction={
        <div className="flex items-center gap-2 min-[800px]:hidden">
          {szkic.length > 0 && (
            <span className="inline-flex h-5 items-center gap-1.5 rounded-md bg-lime px-[7px] text-xs font-medium text-lime-foreground before:size-1.5 before:rounded-full before:bg-current before:content-['']">
              {`${szkic.length} ${forma === "one" ? "aktywny" : forma === "few" ? "aktywne" : "aktywnych"}`}
            </span>
          )}
          <button type="button" aria-label="Zamknij" onClick={onClose} className={KOLKO}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-3.5 pb-[max(20px,env(safe-area-inset-bottom))]">
        {api.fields.map((f) => {
          const obecny = szkic.find((c) => swoj(f, c));
          if ((f.type === "select" || f.type === "status") && f.config.options?.length) {
            const wybrane = Array.isArray(obecny?.value) ? (obecny.value as string[]) : [];
            return (
              <div key={f.id} className={SEKCJA}>
                <span className={ETYKIETA}>{f.name}</span>
                <div role="group" aria-label={f.name} className="flex flex-wrap gap-1.5">
                  {f.config.options.map((o) => {
                    const zaznaczona = wybrane.includes(o.id);
                    return (
                      <button
                        key={o.id}
                        type="button"
                        aria-pressed={zaznaczona}
                        onClick={() => {
                          const value = zaznaczona ? wybrane.filter((id) => id !== o.id) : [...wybrane, o.id];
                          ustaw(f, value.length ? { field_id: f.id, op: "in", value } : null);
                        }}
                        className={cn(
                          CHIP,
                          zaznaczona ? "border-[#18181b] bg-[#18181b] text-white" : "border-black/12 bg-white text-[#27272a]",
                        )}
                      >
                        {o.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          }
          if (f.type === "rating") {
            return (
              <div key={f.id} className={SEKCJA}>
                <span className={ETYKIETA}>{f.name}</span>
                {segment(
                  f,
                  [
                    { etykieta: "Dowolna", warunek: null },
                    ...OCENY.map((n) => ({
                      etykieta: n === 5 ? "★ 5" : `★ ${n}+`,
                      warunek: { field_id: f.id, op: "gte" as const, value: n },
                    })),
                  ],
                  obecny,
                )}
              </div>
            );
          }
          if (f.type === "date") {
            return (
              <div key={f.id} className={SEKCJA}>
                <span className={ETYKIETA}>{f.name}</span>
                {segment(
                  f,
                  [
                    { etykieta: "Kiedykolwiek", warunek: null },
                    { etykieta: `W ${today.slice(0, 4)}`, warunek: { field_id: f.id, op: "this_year" } },
                    { etykieta: `Ostatnie ${DNI} dni`, warunek: { field_id: f.id, op: "last_days", value: DNI } },
                  ],
                  obecny,
                )}
              </div>
            );
          }
          return null;
        })}
        <div className="flex gap-2.5">
          <button
            type="button"
            disabled={zapisuje}
            onClick={() => void zapisz([])}
            className={cn(PRZYCISK, "flex-1 bg-[#f4f4f5] text-[#18181b]")}
          >
            Wyczyść
          </button>
          <button
            type="button"
            disabled={zapisuje}
            onClick={() => void zapisz(szkic)}
            className={cn(PRZYCISK, "flex-[2] bg-[#18181b] text-white")}
          >
            {`Pokaż ${wynik} ${noun[formaWyniku === "one" ? 0 : formaWyniku === "few" ? 1 : 2]}`}
          </button>
        </div>
      </div>
    </FormDialog>
  );
}
