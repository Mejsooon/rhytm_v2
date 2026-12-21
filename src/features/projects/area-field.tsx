"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DIALOG_CHIP } from "@/features/learn/genres-dialog";
import { FERR, FLD, INPUT, LBL_12, useSave } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { saveArea } from "./area-actions";
import type { Area } from "./model";
import { areaInputSchema, AREA_TAKEN } from "./schemas";

// The field label of the project dialogs (12 px in the simplified layout)
export const LABEL = cn(LBL_12, "leading-5");

export const NEW_AREA_ID = "pj-new-area";

// A name that was typed but not added would be lost when the project is saved; true = its field got the focus
export function focusUnsavedArea() {
  const field = document.getElementById("ar-n");
  if (!(field instanceof HTMLInputElement) || field.value.trim() === "") return false;
  field.focus();
  return true;
}

export function AreaForm({
  areas,
  area,
  onSaved,
  onCancel,
}: {
  areas: Area[];
  area: Area | null;
  // before: the name from before the change, for undo
  onSaved: (a: Area, before?: Area) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(area?.name ?? "");
  const [tried, setTried] = useState(false);
  const [serverError, setServerError] = useState("");
  const { pending, save: send } = useSave();

  const typed = name.trim();
  const taken = areas.some((a) => a.id !== area?.id && a.name.toLowerCase() === typed.toLowerCase());
  const nameError = areaInputSchema.shape.name.safeParse(name).error?.issues[0].message ?? (taken ? AREA_TAKEN : "");
  const error = (tried && nameError) || serverError;

  async function save() {
    setTried(true);
    if (nameError) return document.getElementById("ar-n")?.focus();
    setServerError("");
    const result = await send(() => saveArea({ id: area?.id ?? null, name: typed }));
    if (!result) return;
    if (!result.ok) return setServerError(result.message);
    const id = area?.id ?? ("id" in result ? result.id : undefined);
    if (id !== undefined) onSaved({ id, name: typed }, "before" in result ? result.before : undefined);
  }

  return (
    <div className="flex flex-none flex-col gap-2.5 rounded-[8px] border border-black/[.07] bg-[#fafaf8] p-3">
      <div className={FLD}>
        <label htmlFor="ar-n" className={LABEL}>
          {area ? "Nazwa obszaru" : "Nowy obszar"}
        </label>
        <Input
          id="ar-n"
          autoFocus
          autoComplete="off"
          maxLength={30}
          placeholder="np. Wolontariat"
          value={name}
          aria-invalid={error !== ""}
          aria-describedby={error ? "ar-error" : undefined}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            // In the project dialog Enter would save the whole project
            e.stopPropagation();
            void save();
          }}
          className={cn(INPUT, "bg-white font-sans")}
        />
        {error && (
          <span id="ar-error" role="alert" className={FERR}>
            {error}
          </span>
        )}
      </div>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" className="border-black/10 bg-white text-[13.5px]" disabled={pending} onClick={onCancel}>
          Anuluj
        </Button>
        <Button size="sm" className="text-[13.5px]" disabled={pending} onClick={() => void save()}>
          {area ? "Zapisz" : "Dodaj"}
        </Button>
      </div>
    </div>
  );
}

export function AreaField({
  areas,
  value,
  onChange,
  adding,
  onAdding,
}: {
  areas: Area[];
  value: string;
  onChange: (id: string) => void;
  // The dialog holds this state, because Escape closes the form first
  adding: boolean;
  onAdding: (v: boolean) => void;
}) {
  // An area added in this dialog, before it arrives from the server
  const [added, setAdded] = useState<Area[]>([]);
  const list = [...areas, ...added.filter((d) => !areas.some((a) => a.id === d.id))];

  return (
    <div className={FLD}>
      <span className={LABEL}>Obszar</span>
      <div className="flex flex-wrap gap-1.5">
        {/* contents: "+ Nowy" wraps together with the areas */}
        <ToggleGroup type="single" aria-label="Obszar projektu" value={value} onValueChange={(v) => v && onChange(v)} spacing={1.5} className="contents">
          {list.map((a) => (
            <ToggleGroupItem key={a.id} value={a.id} className={cn(DIALOG_CHIP, "max-w-full")}>
              <span className="truncate">{a.name}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Button
          id={NEW_AREA_ID}
          type="button"
          variant="outline"
          aria-expanded={adding}
          className={cn(DIALOG_CHIP, "border-dashed text-[#52525b] shadow-none")}
          onClick={() => onAdding(true)}
        >
          + Nowy
        </Button>
      </div>
      {adding && (
        <AreaForm
          areas={list}
          area={null}
          onSaved={(a) => {
            setAdded((d) => [...d, a]);
            onChange(a.id);
            onAdding(false);
          }}
          onCancel={() => onAdding(false)}
        />
      )}
    </div>
  );
}
