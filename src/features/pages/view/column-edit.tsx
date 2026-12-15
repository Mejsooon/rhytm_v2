"use client";

// Okienko kolumny po kliknięciu nagłówka (CMPageColumnEdit, CMPageNumber): nazwa, typ, opcje, ustawienia liczby i daty,
// a bez zmian: sortowanie, przesuwanie, ukrycie i usunięcie
import { useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, ChevronDown, EyeOff, Trash2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  changeWarning,
  COLUMN_TYPES,
  columnMax,
  draftChanged,
  draftErrors,
  draftOf,
  draftWithFormat,
  draftWithType,
  formatNumber,
  NUMBER_COLORS,
  NUMBER_FORMAT_META,
  planColumnChange,
  sortLabels,
  typeLabel,
  visibleFields,
  withNewOption,
  type ColumnDraft,
  type PageField,
} from "../page-model";
import type { PageStore } from "../use-page-store";
import { BLAD, CalendarSwitch, Chips, FLD, FORMATY, LBL, opisTypu, PODPOWIEDZ, POLE, PRZYCISK, STOPKA } from "./column-new";
import { TypeIcon } from "./parts";

const POZYCJA = "flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-[6px] border-0 bg-transparent px-2 text-left text-[13.5px] text-[#18181b] outline-none hover:bg-black/[.04] focus-visible:bg-black/[.06] [&>svg]:size-3.5 [&>svg]:flex-none [&>svg]:text-[#6b6b73]";
const KRESKA = "my-1.5 h-px bg-black/[.07]";
const POD_TABELA = [
  { id: "none" as const, label: "Nic" },
  { id: "sum" as const, label: "Suma" },
  { id: "avg" as const, label: "Średnia" },
];
const JAKO = [
  { id: "num" as const, label: "Liczba" },
  { id: "bar" as const, label: "Pasek" },
  { id: "ring" as const, label: "Pierścień" },
];

export function ColumnEdit({ store, field, onClose }: { store: PageStore; field: PageField; onClose: () => void }) {
  const { fields, rows, settings } = store;
  const [draft, setDraft] = useState(() => draftOf(field));
  const [typy, setTypy] = useState(false);
  const [proba, setProba] = useState(false);
  const opcjeRef = useRef<HTMLDivElement>(null);

  const bledy = proba ? draftErrors(draft, fields, field.id) : {};
  const zmieniona = draftChanged(draft, field);
  const wybor = draft.type === "select" || draft.type === "status";
  const plan = planColumnChange(field, draft, rows);
  const poZmianie = (r: (typeof rows)[number]) => (r.id in plan.values ? plan.values[r.id] : r.values[field.id]);
  const ostrzezenie = typy ? "" : changeWarning(field, draft, rows);
  const widoczne = visibleFields(fields, settings);
  const miejsce = widoczne.findIndex((f) => f.id === field.id);
  const [rosnaco, malejaco] = sortLabels(field);
  const sort = settings.sort.find((k) => k.field_id === field.id)?.dir;
  const hint = draft.type !== field.type && !typy ? opisTypu(draft.type, fields.filter((f) => f !== field)) : "";
  // Największa wartość po zmianie, gdy pasek ma się liczyć do niej
  const najwieksza =
    draft.type === "number" && draft.show !== "num"
      ? columnMax({ ...plan.field, config: { ...plan.field.config, max: undefined } }, rows.map((r) => (r.id in plan.values ? { ...r, values: { ...r.values, [field.id]: plan.values[r.id] } } : r)))
      : 0;

  const zmien = (patch: Partial<ColumnDraft>) => {
    setProba(false);
    setDraft({ ...draft, ...patch });
  };
  const zapisz = () => {
    if (!zmieniona) return onClose();
    if (Object.keys(draftErrors(draft, fields, field.id)).length) return setProba(true);
    void store.saveField(field.id, draft);
    onClose();
  };
  const enter = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    zapisz();
  };
  const sortuj = (dir: "asc" | "desc") => {
    store.setSettings({ sort: sort === dir ? [] : [{ field_id: field.id, dir }] });
    onClose();
  };

  return (
    <div className="flex flex-col gap-3">
      <label className={FLD}>
        <span className={LBL}>Nazwa kolumny</span>
        <Input value={draft.name} maxLength={60} aria-label="Nazwa edytowanej kolumny" aria-invalid={!!bledy.name} onChange={(e) => zmien({ name: e.target.value })} onKeyDown={enter} className={POLE} />
        <Blad>{bledy.name}</Blad>
      </label>

      <div className={FLD}>
        <span className={LBL}>Typ</span>
        {field.isTitle ? (
          <span className="text-[13px] leading-[18px] text-[#52525b]">Tekst. To główna kolumna, jej typu nie zmienisz.</span>
        ) : (
          <button
            type="button"
            aria-expanded={typy}
            aria-label={`Typ: ${typeLabel(draft.type)}`}
            onClick={() => setTypy(!typy)}
            className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-[6px] border border-black/10 bg-white px-2.5 text-left text-[14px] text-[#18181b] outline-none focus-visible:shadow-focus"
          >
            <TypeIcon type={draft.type} className="text-[#6b6b73]" />
            <span className="flex-1">{typeLabel(draft.type)}</span>
            <ChevronDown aria-hidden="true" className="size-3.5 text-[#6b6b73]" />
          </button>
        )}
        {typy && (
          <div role="radiogroup" aria-label="Typ kolumny" className="flex flex-col">
            {COLUMN_TYPES.map((t) => (
              <button
                key={t.type}
                type="button"
                role="radio"
                aria-checked={draft.type === t.type}
                onClick={() => {
                  setTypy(false);
                  setProba(false);
                  setDraft(draftWithType(draft, t.type, field, rows));
                }}
                className={POZYCJA}
              >
                <TypeIcon type={t.type} />
                {t.label}
                {draft.type === t.type && <Check aria-hidden="true" className="ml-auto text-[#2f5239]!" />}
              </button>
            ))}
          </div>
        )}
      </div>

      {draft.type === "number" && !typy && (
        <>
          <div className={FLD}>
            <span className={LBL}>Format</span>
            <Chips label="Format liczby" value={draft.format} options={FORMATY} onChange={(f) => setDraft(draftWithFormat(draft, f))} />
          </div>
          <div className={FLD}>
            <span className={LBL}>Pod tabelą</span>
            <Chips label="Podsumowanie pod tabelą" value={draft.sum} options={POD_TABELA.filter((s) => s.id !== "sum" || draft.format !== "percent")} onChange={(sum) => zmien({ sum })} />
          </div>
          <div className={FLD}>
            <span className={LBL}>Pokaż jako</span>
            <div role="radiogroup" aria-label="Pokaż jako" className="grid grid-cols-3 gap-1.5">
              {JAKO.map((j) => (
                <button
                  key={j.id}
                  type="button"
                  role="radio"
                  aria-checked={draft.show === j.id}
                  onClick={() => zmien({ show: j.id })}
                  className="flex h-[58px] cursor-pointer flex-col items-center justify-between gap-1.5 rounded-[6px] border border-black/10 bg-white px-1 pt-2.5 pb-2 text-[12.5px] leading-4 text-[#18181b] outline-none focus-visible:shadow-focus aria-checked:border-[#18181b] aria-checked:shadow-[inset_0_0_0_1px_#18181b]"
                >
                  <Wzor show={j.id} color={NUMBER_COLORS[draft.color].color} />
                  {j.label}
                </button>
              ))}
            </div>
          </div>
          {draft.show !== "num" && (
            <>
              <div className={FLD}>
                <span className={LBL}>Kolor</span>
                <div role="radiogroup" aria-label="Kolor" className="flex h-9 items-center gap-1.5">
                  {NUMBER_COLORS.map((k, i) => (
                    <button
                      key={k.color}
                      type="button"
                      role="radio"
                      aria-checked={draft.color === i}
                      aria-label={k.name}
                      onClick={() => zmien({ color: i })}
                      className="size-6 cursor-pointer rounded-[4px] border-0 outline-none focus-visible:shadow-focus aria-checked:shadow-[0_0_0_2px_#fff,0_0_0_3.5px_#18181b]"
                      style={{ background: k.color }}
                    />
                  ))}
                </div>
              </div>
              <div className={FLD}>
                <span className={LBL}>Pełne wypełnienie to</span>
                <div role="radiogroup" aria-label="Pełne wypełnienie" className="-mx-1.5">
                  <Radio on={draft.max === ""} onClick={() => zmien({ max: "" })}>
                    {draft.format === "percent" ? "100%" : "Największa w kolumnie"}
                  </Radio>
                  <Radio on={draft.max !== ""} onClick={() => draft.max === "" && zmien({ max: String(najwieksza || 100).replace(".", ",") })}>
                    Własna liczba
                  </Radio>
                </div>
                {draft.max !== "" && (
                  <span className="relative block">
                    <Input
                      value={draft.max.trim()}
                      inputMode="decimal"
                      aria-label="Pełne wypełnienie, liczba"
                      aria-invalid={!!bledy.max}
                      // Spacja zamiast pustego: „Własna liczba” zostaje wybrana, gdy pole jest wyczyszczone
                      onChange={(e) => zmien({ max: e.target.value || " " })}
                      onKeyDown={enter}
                      className={cn(POLE, "pr-9 tabular-nums")}
                    />
                    <i className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[12.5px] text-[#6b6b73] not-italic">{NUMBER_FORMAT_META[draft.format].unit.trim()}</i>
                  </span>
                )}
                {draft.max === "" && draft.format !== "percent" && <span className="text-[12px] leading-4 text-[#52525b]">Teraz to {formatNumber(najwieksza, draft.format)}.</span>}
                <Blad>{bledy.max}</Blad>
              </div>
            </>
          )}
        </>
      )}

      {wybor && !typy && (
        <div className={FLD}>
          <span className={LBL}>Opcje · {draft.options.length}</span>
          <div ref={opcjeRef} className="-m-[3px] flex max-h-[230px] flex-col gap-1 overflow-auto p-[3px]">
            {draft.options.map((o, i) => (
              <span key={o.id} className="flex items-center gap-2">
                <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: o.color || "#a1a1aa" }} />
                <Input
                  data-fokus=""
                  value={o.label}
                  maxLength={60}
                  aria-label={`Opcja ${i + 1}`}
                  onChange={(e) => zmien({ options: draft.options.map((x) => (x.id === o.id ? { ...x, label: e.target.value } : x)) })}
                  onKeyDown={enter}
                  className={cn(POLE, "h-8 min-w-0 flex-1 px-2")}
                />
                <span title="Ile wierszy ma tę opcję" className="min-w-3.5 text-right text-[12px] text-[#6b6b73] tabular-nums">
                  {rows.filter((r) => poZmianie(r) === o.id).length}
                </span>
                <button
                  type="button"
                  aria-label={`Usuń opcję: ${o.label || i + 1}`}
                  onClick={() => zmien({ options: draft.options.filter((x) => x.id !== o.id) })}
                  className="grid size-7 flex-none cursor-pointer place-items-center rounded-[6px] border-0 bg-transparent text-[#6b6b73] outline-none hover:bg-[rgba(180,35,24,.08)] hover:text-[#b42318] focus-visible:shadow-focus"
                >
                  <X aria-hidden="true" className="size-[13px]" />
                </button>
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              flushSync(() => {
                setProba(false);
                setDraft(withNewOption(draft));
              });
              [...(opcjeRef.current?.querySelectorAll("input") ?? [])].at(-1)?.focus();
            }}
            className={cn(POZYCJA, "text-[#52525b]")}
          >
            + Dodaj opcję
          </button>
          <Blad>{bledy.options}</Blad>
        </div>
      )}

      {draft.type === "date" && !typy && <CalendarSwitch on={draft.calendar} onChange={(calendar) => zmien({ calendar })} />}
      {hint && <span className={PODPOWIEDZ}>{hint}</span>}
      {ostrzezenie && (
        <span role="status" className={cn(PODPOWIEDZ, "bg-[#fdf6dc] text-[#7a5a06]")}>
          {ostrzezenie}
        </span>
      )}

      {zmieniona ? (
        <div className={cn(STOPKA, "-bottom-3 -mx-3 -mb-3 p-3")}>
          <Button variant="outline" className={cn(PRZYCISK, "border-black/10 bg-white hover:bg-[#f6f6f6]")} onClick={onClose}>
            Anuluj
          </Button>
          <Button className={cn(PRZYCISK, "shadow-none")} onClick={zapisz}>
            Zapisz
          </Button>
        </div>
      ) : (
        !typy && (
          <div className="-mx-1.5 -mb-1.5 flex flex-col border-t border-black/[.07] pt-1.5">
            <button type="button" aria-pressed={sort === "asc"} className={POZYCJA} onClick={() => sortuj("asc")}>
              <ArrowUp aria-hidden="true" />
              {rosnaco}
              {sort === "asc" && <Check aria-hidden="true" className="ml-auto text-[#2f5239]!" />}
            </button>
            <button type="button" aria-pressed={sort === "desc"} className={POZYCJA} onClick={() => sortuj("desc")}>
              <ArrowDown aria-hidden="true" />
              {malejaco}
              {sort === "desc" && <Check aria-hidden="true" className="ml-auto text-[#2f5239]!" />}
            </button>
            <span className={KRESKA} />
            {miejsce > 0 && (
              <button type="button" className={POZYCJA} onClick={() => void store.moveField(field.id, miejsce - 1)}>
                <ArrowLeft aria-hidden="true" />
                Przesuń w lewo
              </button>
            )}
            {miejsce < widoczne.length - 1 && (
              <button type="button" className={POZYCJA} onClick={() => void store.moveField(field.id, miejsce + 1)}>
                <ArrowRight aria-hidden="true" />
                Przesuń w prawo
              </button>
            )}
            {!field.isTitle && (
              <>
                <button
                  type="button"
                  className={POZYCJA}
                  onClick={() => {
                    onClose();
                    store.setSettings({ hidden_field_ids: [...settings.hidden_field_ids, field.id] }, `Ukryto kolumnę „${field.name}”, dane zostają`);
                  }}
                >
                  <EyeOff aria-hidden="true" />
                  Ukryj kolumnę
                </button>
                <span className={KRESKA} />
                <button
                  type="button"
                  className={cn(POZYCJA, "text-[#b42318] [&>svg]:text-[#b42318]")}
                  onClick={() => {
                    onClose();
                    void store.deleteField(field.id);
                  }}
                >
                  <Trash2 aria-hidden="true" />
                  Usuń kolumnę
                </button>
              </>
            )}
          </div>
        )
      )}
    </div>
  );
}

function Blad({ children }: { children?: string }) {
  return children ? (
    <span role="alert" className={BLAD}>
      {children}
    </span>
  ) : null;
}

function Radio({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onClick} className={POZYCJA}>
      <i aria-hidden="true" className={cn("size-3.5 flex-none rounded-full", on ? "border-4 border-[#18181b]" : "border border-[#8a8a86]")} />
      {children}
    </button>
  );
}

// Próbka w „Pokaż jako”: 42, pasek i pierścień wypełnione w 65%
function Wzor({ show, color }: { show: "num" | "bar" | "ring"; color: string }) {
  if (show === "num") return <span className="font-mono text-[13px] leading-[18px]">42</span>;
  if (show === "bar") {
    return (
      <span aria-hidden="true" className="my-[7px] h-1 w-14 overflow-hidden rounded-[2px] bg-black/[.08]">
        <i className="block h-full w-[65%] rounded-[2px]" style={{ background: color }} />
      </span>
    );
  }
  const maska = "radial-gradient(closest-side,transparent 60%,#000 62%)";
  return <span aria-hidden="true" className="size-4 rounded-full" style={{ background: `conic-gradient(${color} 65%,rgba(0,0,0,.1) 0)`, WebkitMask: maska, mask: maska }} />;
}
