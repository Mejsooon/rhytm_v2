"use client";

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
import type { DatabaseStore } from "../database-store";
import { ERROR, CalendarSwitch, Chips, FLD, FORMATS, LBL, typeHint, HINT, INPUT, BUTTON, FOOTER } from "./column-new";
import { TypeIcon } from "./parts";

const MENU_ITEM = "flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-[6px] border-0 bg-transparent px-2 text-left text-[13.5px] text-[#18181b] outline-none hover:bg-black/[.04] focus-visible:bg-black/[.06] [&>svg]:size-3.5 [&>svg]:flex-none [&>svg]:text-[#6b6b73]";
const DIVIDER = "my-1.5 h-px bg-black/[.07]";
const FOOTER_OPTIONS = [
  { id: "none" as const, label: "Nic" },
  { id: "sum" as const, label: "Suma" },
  { id: "avg" as const, label: "Średnia" },
];
const SHOW_AS = [
  { id: "num" as const, label: "Liczba" },
  { id: "bar" as const, label: "Pasek" },
  { id: "ring" as const, label: "Pierścień" },
];

export function ColumnEdit({ store, field, onClose }: { store: DatabaseStore; field: PageField; onClose: () => void }) {
  const { fields, rows, settings } = store;
  const [draft, setDraft] = useState(() => draftOf(field));
  const [showTypes, setShowTypes] = useState(false);
  const [tried, setTried] = useState(false);
  const optionsRef = useRef<HTMLDivElement>(null);

  const errors = tried ? draftErrors(draft, fields, field.id) : {};
  const changed = draftChanged(draft, field);
  const hasOptions = draft.type === "select" || draft.type === "status";
  const plan = planColumnChange(field, draft, rows);
  const valueAfterChange = (r: (typeof rows)[number]) => (r.id in plan.values ? plan.values[r.id] : r.values[field.id]);
  const warning = showTypes ? "" : changeWarning(field, draft, rows);
  const visible = visibleFields(fields, settings);
  const position = visible.findIndex((f) => f.id === field.id);
  const [ascending, descending] = sortLabels(field);
  const sort = settings.sort.find((k) => k.field_id === field.id)?.dir;
  const hint = draft.type !== field.type && !showTypes ? typeHint(draft.type) : "";
  // The largest value after the change, when the bar is measured against it
  const largest =
    draft.type === "number" && draft.show !== "num"
      ? columnMax({ ...plan.field, config: { ...plan.field.config, max: undefined } }, rows.map((r) => (r.id in plan.values ? { ...r, values: { ...r.values, [field.id]: plan.values[r.id] } } : r)))
      : 0;

  const change = (patch: Partial<ColumnDraft>) => {
    setTried(false);
    setDraft({ ...draft, ...patch });
  };
  const save = () => {
    if (!changed) return onClose();
    if (Object.keys(draftErrors(draft, fields, field.id)).length) return setTried(true);
    void store.saveField(field.id, draft);
    onClose();
  };
  const enter = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    save();
  };
  const toggleSort = (dir: "asc" | "desc") => {
    store.setSettings({ sort: sort === dir ? [] : [{ field_id: field.id, dir }] });
    onClose();
  };

  return (
    <div className="flex flex-col gap-3">
      <label className={FLD}>
        <span className={LBL}>Nazwa kolumny</span>
        <Input value={draft.name} maxLength={60} aria-label="Nazwa edytowanej kolumny" aria-invalid={!!errors.name} onChange={(e) => change({ name: e.target.value })} onKeyDown={enter} className={INPUT} />
        <FieldError>{errors.name}</FieldError>
      </label>

      <div className={FLD}>
        <span className={LBL}>Typ</span>
        {field.isTitle ? (
          <span className="text-[13px] leading-[18px] text-[#52525b]">Tekst. To główna kolumna, jej typu nie zmienisz.</span>
        ) : (
          <button
            type="button"
            aria-expanded={showTypes}
            aria-label={`Typ: ${typeLabel(draft.type)}`}
            onClick={() => setShowTypes(!showTypes)}
            className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-[6px] border border-black/10 bg-white px-2.5 text-left text-[14px] text-[#18181b] outline-none focus-visible:shadow-focus"
          >
            <TypeIcon type={draft.type} className="text-[#6b6b73]" />
            <span className="flex-1">{typeLabel(draft.type)}</span>
            <ChevronDown aria-hidden="true" className="size-3.5 text-[#6b6b73]" />
          </button>
        )}
        {showTypes && (
          <div role="radiogroup" aria-label="Typ kolumny" className="flex flex-col">
            {COLUMN_TYPES.map((t) => (
              <button
                key={t.type}
                type="button"
                role="radio"
                aria-checked={draft.type === t.type}
                onClick={() => {
                  setShowTypes(false);
                  setTried(false);
                  setDraft(draftWithType(draft, t.type, field, rows));
                }}
                className={MENU_ITEM}
              >
                <TypeIcon type={t.type} />
                {t.label}
                {draft.type === t.type && <Check aria-hidden="true" className="ml-auto text-[#2f5239]!" />}
              </button>
            ))}
          </div>
        )}
      </div>

      {draft.type === "number" && !showTypes && (
        <>
          <div className={FLD}>
            <span className={LBL}>Format</span>
            <Chips label="Format liczby" value={draft.format} options={FORMATS} onChange={(f) => setDraft(draftWithFormat(draft, f))} />
          </div>
          <div className={FLD}>
            <span className={LBL}>Pod kolumną</span>
            <Chips label="Podsumowanie pod kolumną" value={draft.sum} options={FOOTER_OPTIONS.filter((s) => s.id !== "sum" || draft.format !== "percent")} onChange={(sum) => change({ sum })} />
          </div>
          <div className={FLD}>
            <span className={LBL}>Pokaż jako</span>
            <div role="radiogroup" aria-label="Pokaż jako" className="grid grid-cols-3 gap-1.5">
              {SHOW_AS.map((j) => (
                <button
                  key={j.id}
                  type="button"
                  role="radio"
                  aria-checked={draft.show === j.id}
                  onClick={() => change({ show: j.id })}
                  className="flex h-[58px] cursor-pointer flex-col items-center justify-between gap-1.5 rounded-[6px] border border-black/10 bg-white px-1 pt-2.5 pb-2 text-[12.5px] leading-4 text-[#18181b] outline-none focus-visible:shadow-focus aria-checked:border-[#18181b] aria-checked:shadow-[inset_0_0_0_1px_#18181b]"
                >
                  <Sample show={j.id} color={NUMBER_COLORS[draft.color].color} />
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
                      onClick={() => change({ color: i })}
                      className="size-6 cursor-pointer rounded-[4px] border-0 outline-none focus-visible:shadow-focus aria-checked:shadow-[0_0_0_2px_#fff,0_0_0_3.5px_#18181b]"
                      style={{ background: k.color }}
                    />
                  ))}
                </div>
              </div>
              <div className={FLD}>
                <span className={LBL}>Pełne wypełnienie to</span>
                <div role="radiogroup" aria-label="Pełne wypełnienie" className="-mx-1.5">
                  <Radio on={draft.max === ""} onClick={() => change({ max: "" })}>
                    {draft.format === "percent" ? "100%" : "Największa w kolumnie"}
                  </Radio>
                  <Radio on={draft.max !== ""} onClick={() => draft.max === "" && change({ max: String(largest || 100).replace(".", ",") })}>
                    Własna liczba
                  </Radio>
                </div>
                {draft.max !== "" && (
                  <span className="relative block">
                    <Input
                      value={draft.max.trim()}
                      inputMode="decimal"
                      aria-label="Pełne wypełnienie, liczba"
                      aria-invalid={!!errors.max}
                      // A space instead of an empty text: the custom number stays chosen when the field is cleared
                      onChange={(e) => change({ max: e.target.value || " " })}
                      onKeyDown={enter}
                      className={cn(INPUT, "pr-9 tabular-nums")}
                    />
                    <i className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[12.5px] text-[#6b6b73] not-italic">{NUMBER_FORMAT_META[draft.format].unit.trim()}</i>
                  </span>
                )}
                {draft.max === "" && draft.format !== "percent" && <span className="text-[12px] leading-4 text-[#52525b]">Teraz to {formatNumber(largest, draft.format)}.</span>}
                <FieldError>{errors.max}</FieldError>
              </div>
            </>
          )}
        </>
      )}

      {hasOptions && !showTypes && (
        <div className={FLD}>
          <span className={LBL}>Opcje · {draft.options.length}</span>
          <div ref={optionsRef} className="-m-[3px] flex max-h-[230px] flex-col gap-1 overflow-auto p-[3px]">
            {draft.options.map((o, i) => (
              <span key={o.id} className="flex items-center gap-2">
                <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: o.color || "#a1a1aa" }} />
                <Input
                  data-focus=""
                  value={o.label}
                  maxLength={60}
                  aria-label={`Opcja ${i + 1}`}
                  onChange={(e) => change({ options: draft.options.map((x) => (x.id === o.id ? { ...x, label: e.target.value } : x)) })}
                  onKeyDown={enter}
                  className={cn(INPUT, "h-8 min-w-0 flex-1 px-2")}
                />
                <span title="Ile wierszy ma tę opcję" className="min-w-3.5 text-right text-[12px] text-[#6b6b73] tabular-nums">
                  {rows.filter((r) => valueAfterChange(r) === o.id).length}
                </span>
                <button
                  type="button"
                  aria-label={`Usuń opcję: ${o.label || i + 1}`}
                  onClick={() => change({ options: draft.options.filter((x) => x.id !== o.id) })}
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
                setTried(false);
                setDraft(withNewOption(draft));
              });
              [...(optionsRef.current?.querySelectorAll("input") ?? [])].at(-1)?.focus();
            }}
            className={cn(MENU_ITEM, "text-[#52525b]")}
          >
            + Dodaj opcję
          </button>
          <FieldError>{errors.options}</FieldError>
        </div>
      )}

      {draft.type === "date" && !showTypes && <CalendarSwitch on={draft.calendar} onChange={(calendar) => change({ calendar })} />}
      {hint && <span className={HINT}>{hint}</span>}
      {warning && (
        <span role="status" className={cn(HINT, "bg-[#fdf6dc] text-[#7a5a06]")}>
          {warning}
        </span>
      )}

      {changed ? (
        <div className={cn(FOOTER, "-bottom-3 -mx-3 -mb-3 p-3")}>
          <Button variant="outline" className={cn(BUTTON, "border-black/10 bg-white hover:bg-[#f6f6f6]")} onClick={onClose}>
            Anuluj
          </Button>
          <Button className={cn(BUTTON, "shadow-none")} onClick={save}>
            Zapisz
          </Button>
        </div>
      ) : (
        !showTypes && (
          <div className="-mx-1.5 -mb-1.5 flex flex-col border-t border-black/[.07] pt-1.5">
            <button type="button" aria-pressed={sort === "asc"} className={MENU_ITEM} onClick={() => toggleSort("asc")}>
              <ArrowUp aria-hidden="true" />
              {ascending}
              {sort === "asc" && <Check aria-hidden="true" className="ml-auto text-[#2f5239]!" />}
            </button>
            <button type="button" aria-pressed={sort === "desc"} className={MENU_ITEM} onClick={() => toggleSort("desc")}>
              <ArrowDown aria-hidden="true" />
              {descending}
              {sort === "desc" && <Check aria-hidden="true" className="ml-auto text-[#2f5239]!" />}
            </button>
            <span className={DIVIDER} />
            {position > 0 && (
              <button type="button" className={MENU_ITEM} onClick={() => void store.moveField(field.id, position - 1)}>
                <ArrowLeft aria-hidden="true" />
                Przesuń w lewo
              </button>
            )}
            {position < visible.length - 1 && (
              <button type="button" className={MENU_ITEM} onClick={() => void store.moveField(field.id, position + 1)}>
                <ArrowRight aria-hidden="true" />
                Przesuń w prawo
              </button>
            )}
            {!field.isTitle && (
              <>
                <button
                  type="button"
                  className={MENU_ITEM}
                  onClick={() => {
                    onClose();
                    store.setSettings({ hidden_field_ids: [...settings.hidden_field_ids, field.id] }, `Ukryto kolumnę „${field.name}”, dane zostają`);
                  }}
                >
                  <EyeOff aria-hidden="true" />
                  Ukryj kolumnę
                </button>
                <span className={DIVIDER} />
                <button
                  type="button"
                  className={cn(MENU_ITEM, "text-[#b42318] [&>svg]:text-[#b42318]")}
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

function FieldError({ children }: { children?: string }) {
  return children ? (
    <span role="alert" className={ERROR}>
      {children}
    </span>
  ) : null;
}

function Radio({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onClick} className={MENU_ITEM}>
      <i aria-hidden="true" className={cn("size-3.5 flex-none rounded-full", on ? "border-4 border-[#18181b]" : "border border-[#8a8a86]")} />
      {children}
    </button>
  );
}

function Sample({ show, color }: { show: "num" | "bar" | "ring"; color: string }) {
  if (show === "num") return <span className="font-mono text-[13px] leading-[18px]">42</span>;
  if (show === "bar") {
    return (
      <span aria-hidden="true" className="my-[7px] h-1 w-14 overflow-hidden rounded-[2px] bg-black/[.08]">
        <i className="block h-full w-[65%] rounded-[2px]" style={{ background: color }} />
      </span>
    );
  }
  const mask = "radial-gradient(closest-side,transparent 60%,#000 62%)";
  return <span aria-hidden="true" className="size-4 rounded-full" style={{ background: `conic-gradient(${color} 65%,rgba(0,0,0,.1) 0)`, WebkitMask: mask, mask }} />;
}
