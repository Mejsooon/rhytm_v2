"use client";

// Text, numbers and dates are edited in place, the rest works with one click. page-grid-row draws the row name.
import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Check, ExternalLink } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { cellText, cellValue, editText, isSummed, linkHref, nextEpisode, parseCell, rowTitle, type PageField, type PageRow } from "../page-model";
import type { DatabaseStore } from "../database-store";
import { OptionMenu } from "./option-menu";
import { Favicon, Meter, OptionPill } from "./parts";

export const CHECKBOX =
  "relative grid size-4 cursor-pointer place-items-center rounded-[4px] border border-[#8a8a86] bg-white p-0 text-white outline-none focus-visible:shadow-focus aria-[checked=mixed]:border-[#18181b] aria-[checked=mixed]:bg-[#18181b] aria-checked:border-[#18181b] aria-checked:bg-[#18181b]";
const TEXT = "block min-w-0 truncate";

export function GridCell({ store, row, field }: { store: DatabaseStore; row: PageRow; field: PageField }) {
  switch (field.type) {
    case "select":
    case "status":
      return <OptionCell store={store} row={row} field={field} />;
    case "checkbox": {
      const isChecked = row.values[field.id] === true;
      return (
        <button
          type="button"
          role="checkbox"
          aria-checked={isChecked}
          aria-label={`${field.name}: ${rowTitle(row, store.fields)}`}
          onClick={() => void store.setCell(row.id, field.id, isChecked ? null : true)}
          className={cn(CHECKBOX, "after:absolute after:-inset-1.5")}
        >
          {isChecked && <Check aria-hidden="true" strokeWidth={3.5} className="size-[11px]" />}
        </button>
      );
    }
    case "rating":
      return <RatingCell store={store} row={row} field={field} />;
    case "url": {
      const url = cellValue(row, field, store.rows) as string | null;
      const href = url && linkHref(url);
      if (!url) return <span className="text-[13px] text-[#6b6b73]">—</span>;
      const label = <span className="min-w-0 truncate font-mono text-[12.5px] text-[#3f3f46]">{cellText(url, field)}</span>;
      if (!href) return <span className="flex min-w-0 items-center gap-2.5">{label}</span>;
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Otwórz ${cellText(url, field)} w nowej karcie`}
          className="group/link inline-flex max-w-full min-w-0 items-center gap-2.5 rounded-[4px] align-middle text-[#18181b]! no-underline! outline-none hover:underline! hover:underline-offset-[3px] focus-visible:shadow-focus"
        >
          <Favicon url={url} />
          {label}
          <ExternalLink aria-hidden="true" className="size-3 flex-none text-[#6b6b73] opacity-0 transition-opacity group-hover/link:opacity-100" />
        </a>
      );
    }
    default:
      return <EditableCell store={store} row={row} field={field} />;
  }
}

// Enter and leaving save, Esc keeps the previous value. `onDone` gets the text, or null when nothing changed; `refocus`
// = return focus to the cell button.
export function CellInput({ label, start, number = false, placeholder, className, onDone }: { label: string; start: string; number?: boolean; placeholder?: string; className?: string; onDone: (text: string | null, refocus: boolean) => void }) {
  const [draft, setDraft] = useState(start);
  const done = useRef(false);
  const finish = (save: boolean, refocus: boolean) => {
    if (done.current) return;
    done.current = true;
    onDone(save && draft !== start ? draft : null, refocus);
  };
  return (
    <input
      autoFocus
      aria-label={label}
      value={draft}
      inputMode={number ? "decimal" : undefined}
      placeholder={placeholder}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => finish(true, false)}
      onKeyDown={(e) => {
        if ((e.key !== "Enter" && e.key !== "Escape") || e.nativeEvent.isComposing) return;
        e.preventDefault();
        e.stopPropagation();
        finish(e.key === "Enter", true);
      }}
      className={cn("h-8 w-full min-w-0 rounded-[6px] border border-[#3f7350] bg-white px-1.5 text-[13px] text-[#18181b] outline-none placeholder:text-[#6b6b73]", className)}
    />
  );
}

// A click anywhere in the cell opens the field (see page-grid-row)
function EditableCell({ store, row, field }: { store: DatabaseStore; row: PageRow; field: PageField }) {
  const [editing, setEditing] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => () => setEditing(false), []);
  const { rows, fields } = store;
  const value = cellValue(row, field, rows);
  const text = cellText(value, field);
  const title = rowTitle(row, fields);
  const episode = field.config.role === "episode" ? nextEpisode(row, fields) : null;

  const className = cn(
    TEXT,
    field.type === "text" ? "text-[13px] text-[#52525b]" : "font-mono text-[12.5px] text-[#18181b] tabular-nums",
    (value === null || text === "za darmo") && "text-[#6b6b73]",
  );
  return (
    <div className="flex min-w-0 items-center gap-2">
      {editing ? (
        <CellInput
          label={`${field.name}, ${title}`}
          start={editText(value, field)}
          number={field.type === "number"}
          placeholder={field.type === "date" ? "dd.mm.rrrr" : undefined}
          className="-mx-[7px]"
          onDone={(text, refocus) => {
            flushSync(() => setEditing(false));
            if (refocus) buttonRef.current?.focus();
            if (text === null) return;
            const result = parseCell(field, text);
            if (result.ok) void store.setCell(row.id, field.id, result.value);
            else toast.error(result.message, { id: "pages-error" });
          }}
        />
      ) : isSummed(row, field, rows) ? (
        <span title="Suma podwierszy" className={className}>
          {text}
        </span>
      ) : (
        <button
          ref={buttonRef}
          type="button"
          data-edit=""
          aria-label={`${field.name}, ${title}: ${text}. Edytuj`}
          onClick={() => setEditing(true)}
          className={cn(className, "h-8 cursor-text rounded-[4px] border-0 bg-transparent p-0 text-left outline-none hover:text-[#18181b] focus-visible:shadow-focus", field.type === "text" && "flex-1")}
        >
          {text}
        </button>
      )}
      <Meter value={value} field={field} rows={rows} />
      {episode && (
        <button
          type="button"
          title="+1 odcinek"
          aria-label={`+1 odcinek: ${title}`}
          onClick={() => void store.episode(row.id, "next")}
          className="grid h-8 flex-none cursor-pointer place-items-center rounded-[6px] border border-black/10 bg-white px-2 font-mono text-[12px] font-medium text-[#2f5239] shadow-xs outline-none hover:border-[#cfe3d5] hover:bg-[#ecf5ee] focus-visible:shadow-focus"
        >
          +1
        </button>
      )}
    </div>
  );
}

function OptionCell({ store, row, field }: { store: DatabaseStore; row: PageRow; field: PageField }) {
  const [open, setOpen] = useState(false);
  const pill = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => () => setOpen(false), []);
  const options = field.config.options ?? [];
  const option = options.find((o) => o.id === row.values[field.id]) ?? null;
  return (
    <>
      <button
        ref={pill}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${field.name}, ${rowTitle(row, store.fields)}: ${option?.label ?? "brak"}`}
        title="Kliknij, żeby zmienić"
        onClick={() => setOpen(!open)}
        className="inline-flex max-w-full cursor-pointer rounded-[6px] border-0 bg-transparent p-0 align-middle transition-[filter] outline-none hover:brightness-[.96] focus-visible:shadow-focus aria-expanded:shadow-[0_0_0_2px_#fff,0_0_0_3px_#18181b]"
      >
        <OptionPill option={option} className="text-[14px] font-normal" />
      </button>
      {open && <OptionMenu row={row} field={field} anchor={pill} onClose={() => setOpen(false)} />}
    </>
  );
}

// A click on the current rating clears it. Arrows move between the squares.
function RatingCell({ store, row, field }: { store: DatabaseStore; row: PageRow; field: PageField }) {
  const rating = (cellValue(row, field, store.rows) as number | null) ?? 0;
  return (
    <span
      role="radiogroup"
      aria-label={`${field.name}: ${rowTitle(row, store.fields)}`}
      onKeyDown={(e) => {
        const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        const squares = [...e.currentTarget.children] as HTMLElement[];
        if (step) squares[squares.indexOf(document.activeElement as HTMLElement) + step]?.focus();
      }}
      className="inline-flex items-center align-middle [&:hover>button>i]:bg-[#eec58a] [&>button:hover~button>i]:bg-[#e8e8e6]"
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={n === rating}
          aria-label={`${n} na 5`}
          tabIndex={n === (rating || 1) ? 0 : -1}
          onClick={() => void store.setCell(row.id, field.id, n === rating ? null : n)}
          className="grid h-8 w-4 cursor-pointer place-items-center rounded-[4px] border-0 bg-transparent p-0 outline-none focus-visible:shadow-focus"
        >
          <i aria-hidden="true" className={cn("block size-2.5 rounded-[2px] transition-colors", n <= rating ? "bg-[#d0882a]" : "bg-[#e8e8e6]")} />
        </button>
      ))}
    </span>
  );
}
