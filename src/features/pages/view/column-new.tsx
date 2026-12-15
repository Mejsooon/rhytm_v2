"use client";

// Okienko „Nowa kolumna” (CMPageColumn): nazwa, typ, a potem opcje, format albo przełącznik Kalendarza
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  boardField,
  COLUMN_TYPES,
  draftErrors,
  draftWithFormat,
  emptyDraft,
  linkField,
  NEW_OPTIONS_TEXT,
  NUMBER_FORMAT_META,
  optionsFromText,
  type ColumnDraft,
  type NumberFormat,
  type PageField,
} from "../page-model";
import type { PageStore } from "../use-page-store";
import { KK } from "./page-masthead";
import { OptionPill, TypeIcon } from "./parts";

// .lbl, .fld, .inp, .ferr, .chipb, .cp-h z makiety; używa ich też okienko edycji
export const FLD = "flex min-w-0 flex-col gap-1.5";
export const POLE =
  "h-9 w-full rounded-[6px] border-black/10 px-2.5 text-[14px] shadow-xs focus:border-[#3f7350] focus:shadow-[0_0_0_3px_rgba(63,115,80,.15)]! aria-[invalid=true]:border-[#d92d20] aria-[invalid=true]:shadow-[0_0_0_3px_rgba(217,45,32,.12)]";
export const LBL = cn(KK, "leading-5");
export const BLAD = "text-[12px] leading-4 text-[#b42318]";
export const PODPOWIEDZ = "block rounded-[6px] bg-[#f6faf7] px-2.5 py-2 text-[12.5px] leading-5 text-[#2f5239]";
export const PRZYCISK = "h-8 rounded-[6px] px-3 text-[13.5px]";
// Przyciski okienka przyklejone do dołu: w niskim oknie treść się przewija, a one są zawsze widoczne
export const STOPKA = "sticky z-[1] flex justify-end gap-2 border-t border-black/[.07] bg-white";
const CHIP =
  "inline-flex h-[30px] cursor-pointer items-center rounded-[6px] border border-black/10 bg-white px-[9px] text-[13px] font-medium text-[#3f3f46] shadow-xs outline-none hover:bg-black/[.04] focus-visible:shadow-focus aria-checked:border-[#18181b] aria-checked:bg-[#18181b] aria-checked:text-white";

// Dopisek o typie; „Odblokuje widok…” tylko wtedy, gdy wśród pozostałych kolumn (`inne`) nie ma takiej, która już go daje
export function opisTypu(type: ColumnDraft["type"], inne: PageField[]): string {
  const jest = type === "url" ? linkField(inne) : type === "select" || type === "status" ? boardField(inne) : undefined;
  return jest ? "" : (COLUMN_TYPES.find((t) => t.type === type)?.hint ?? "");
}

export function Chips<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={o.id === value} onClick={() => onChange(o.id)} className={CHIP}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
export const FORMATY = (Object.keys(NUMBER_FORMAT_META) as NumberFormat[]).map((id) => ({ id, label: NUMBER_FORMAT_META[id].label }));

export function CalendarSwitch({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="group flex w-full cursor-pointer items-start gap-2.5 rounded-[6px] border border-black/10 bg-transparent px-3 py-2.5 text-left text-[13px] leading-5 text-[#18181b] outline-none hover:bg-[#f4f4f5] focus-visible:shadow-focus"
    >
      <span
        aria-hidden="true"
        className="relative mt-px h-[18px] w-8 flex-none rounded-full bg-[#8a8a86] transition-colors after:absolute after:top-0.5 after:left-0.5 after:size-3.5 after:rounded-full after:bg-white after:shadow-[0_1px_2px_rgba(0,0,0,.2)] after:transition-transform group-aria-checked:bg-[#3f7350] group-aria-checked:after:translate-x-3.5"
      />
      <span>
        <b className="block font-medium">Pokaż w Kalendarzu</b>
        <span className="mt-0.5 block text-[12px] leading-[1.4] text-[#52525b]">
          {on ? "Wiersz z datą pojawi się u góry tego dnia, jako wpis na cały dzień." : "Włącz, jeśli to termin. Daty typu „Dodano” zostaw tylko w tabeli."}
        </span>
      </span>
    </button>
  );
}

export function ColumnNew({ store, onAdd, onClose }: { store: PageStore; onAdd: () => void; onClose: () => void }) {
  const [draft, setDraft] = useState<ColumnDraft>(emptyDraft);
  const [opcje, setOpcje] = useState("");
  const [proba, setProba] = useState(false);
  const bledy = proba ? draftErrors(draft, store.fields) : {};
  const wybor = draft.type === "select" || draft.type === "status" ? draft.type : null;
  const opis = opisTypu(draft.type, store.fields);

  const zmien = (patch: Partial<ColumnDraft>) => {
    setProba(false);
    setDraft({ ...draft, ...patch });
  };
  const zmienTyp = (type: ColumnDraft["type"]) => {
    if (type !== "select" && type !== "status") return zmien({ type });
    const tekst = opcje.trim() ? opcje : NEW_OPTIONS_TEXT[type];
    setOpcje(tekst);
    zmien({ type, options: optionsFromText(tekst, type) });
  };
  const dodaj = () => {
    if (Object.keys(draftErrors(draft, store.fields)).length) return setProba(true);
    onAdd();
    void store.addField(draft);
    onClose();
  };

  return (
    <div className="flex flex-col gap-2.5">
      <label className={FLD}>
        <span className={LBL}>Nazwa kolumny</span>
        <Input
          value={draft.name}
          maxLength={60}
          placeholder="np. Status"
          aria-label="Nazwa kolumny"
          aria-invalid={!!bledy.name}
          onChange={(e) => zmien({ name: e.target.value })}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            dodaj();
          }}
          className={POLE}
        />
        {bledy.name && (
          <span role="alert" className={BLAD}>
            {bledy.name}
          </span>
        )}
      </label>
      <span className={LBL}>Typ · {COLUMN_TYPES.length}</span>
      <div role="radiogroup" aria-label="Typ kolumny" className="grid grid-cols-2 gap-1">
        {COLUMN_TYPES.map((t) => (
          <button
            key={t.type}
            type="button"
            role="radio"
            aria-checked={draft.type === t.type}
            onClick={() => zmienTyp(t.type)}
            className="group flex min-h-11 min-w-0 cursor-pointer items-center gap-2.5 rounded-[6px] border border-transparent bg-transparent px-2 py-1.5 text-left outline-none hover:bg-black/[.03] focus-visible:shadow-focus aria-checked:border-[#18181b] aria-checked:bg-white"
          >
            <span className="grid size-7 flex-none place-items-center rounded-[6px] bg-black/[.05] text-[#3f3f46] group-aria-checked:bg-[#18181b] group-aria-checked:text-white">
              <TypeIcon type={t.type} className="size-3.5" />
            </span>
            <span className="flex min-w-0 flex-col">
              <b className="text-[13px] leading-5 font-semibold text-[#18181b]">{t.label}</b>
              <span className="truncate text-[11.5px] leading-[15px] text-[#6b6b73]">{t.desc}</span>
            </span>
          </button>
        ))}
      </div>
      {wybor && (
        <label className={FLD}>
          <span className={LBL}>Opcje, po przecinku</span>
          <Input
            value={opcje}
            aria-label="Opcje kolumny"
            aria-invalid={!!bledy.options}
            onChange={(e) => {
              setOpcje(e.target.value);
              zmien({ options: optionsFromText(e.target.value, wybor) });
            }}
            className={POLE}
          />
          {bledy.options && (
            <span role="alert" className={BLAD}>
              {bledy.options}
            </span>
          )}
          <span className="flex flex-wrap gap-1">
            {draft.options.map((o) => (
              <OptionPill key={o.id} option={o} />
            ))}
          </span>
        </label>
      )}
      {draft.type === "number" && (
        <div className={FLD}>
          <span className={LBL}>Format</span>
          <Chips label="Format liczby" value={draft.format} options={FORMATY} onChange={(f) => setDraft(draftWithFormat(draft, f))} />
        </div>
      )}
      {draft.type === "date" && <CalendarSwitch on={draft.calendar} onChange={(calendar) => zmien({ calendar })} />}
      {opis && <span className={PODPOWIEDZ}>{opis}</span>}
      <div className={cn(STOPKA, "-bottom-4 -mx-4 -mb-4 px-4 py-3")}>
        <Button variant="outline" className={cn(PRZYCISK, "border-black/10 bg-white hover:bg-[#f6f6f6]")} onClick={onClose}>
          Anuluj
        </Button>
        <Button className={cn(PRZYCISK, "shadow-none")} onClick={dodaj}>
          Dodaj kolumnę
        </Button>
      </div>
    </div>
  );
}
