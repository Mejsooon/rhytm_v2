"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DIALOG_CHIP } from "@/features/learn/genres-dialog";
import { FERR, FLD, INPUT, LBL_12, useSave } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { saveCategory } from "./category-actions";
import type { Category } from "./model";

// Field labels of the password dialogs, 12 px
export const LABEL = cn(LBL_12, "leading-5");

export const NEW_CATEGORY_ID = "ph-new-category";

// A typed but not added name would be lost when the entry is saved; true = the focus went to its field
export function focusUnsavedCategory() {
  const field = document.getElementById("ct-n");
  if (!(field instanceof HTMLInputElement) || field.value.trim() === "") return false;
  field.focus();
  return true;
}

export function CategoryForm({
  categories,
  category,
  onSaved,
  onCancel,
}: {
  categories: Category[];
  // null = new
  category: Category | null;
  // before: the name from before the change, for "Cofnij"
  onSaved: (c: Category, before?: Category) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(category?.name ?? "");
  const [tried, setTried] = useState(false);
  const [serverError, setServerError] = useState("");
  const { pending, save: run } = useSave();

  const typed = name.trim();
  const lower = typed.toLowerCase();
  const nameError =
    typed === ""
      ? "Wpisz nazwę kategorii."
      : lower === "wszystkie" || categories.some((c) => c.id !== category?.id && c.name.trim().toLowerCase() === lower)
        ? "Taka kategoria już jest."
        : "";
  const error = (tried && nameError) || serverError;

  async function save() {
    setTried(true);
    if (nameError) return document.getElementById("ct-n")?.focus();
    setServerError("");
    const result = await run(() => saveCategory({ id: category?.id ?? null, name: typed }));
    if (!result) return;
    if (!result.ok) return setServerError(result.message);
    const id = category?.id ?? ("id" in result ? result.id : undefined);
    if (id !== undefined) onSaved({ id, name: typed }, "before" in result ? result.before : undefined);
  }

  return (
    <div className="flex flex-none flex-col gap-2.5 rounded-[8px] border border-black/[.07] bg-[#fafaf8] p-3">
      <div className={FLD}>
        <label htmlFor="ct-n" className={LABEL}>
          {category ? "Nazwa kategorii" : "Nowa kategoria"}
        </label>
        <Input
          id="ct-n"
          autoFocus
          autoComplete="off"
          maxLength={30}
          placeholder="np. Bankowość"
          value={name}
          aria-invalid={error !== ""}
          aria-describedby={error ? "ct-error ct-h" : "ct-h"}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            // Enter in the password dialog would save the whole entry
            e.stopPropagation();
            void save();
          }}
          className={cn(INPUT, "bg-white font-sans")}
        />
        {error && (
          <span id="ct-error" role="alert" className={FERR}>
            {error}
          </span>
        )}
        <span id="ct-h" className="text-xs leading-4 text-[#52525b]">
          Nazwa nie jest szyfrowana. Nie wpisuj tu niczego poufnego.
        </span>
      </div>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" className="border-black/10 bg-white text-[13.5px]" disabled={pending} onClick={onCancel}>
          Anuluj
        </Button>
        <Button size="sm" className="text-[13.5px]" disabled={pending} onClick={() => void save()}>
          {category ? "Zapisz" : "Dodaj"}
        </Button>
      </div>
    </div>
  );
}

export function CategoryField({
  categories,
  value,
  onChange,
  adding,
  onAdding,
}: {
  categories: Category[];
  value: string;
  onChange: (id: string) => void;
  // The form "Nowa kategoria" is open; the dialog holds the state, because Escape closes the form first
  adding: boolean;
  onAdding: (v: boolean) => void;
}) {
  // A category added in this dialog, before it arrives from the server
  const [added, setAdded] = useState<Category[]>([]);
  const list = [...categories, ...added.filter((a) => !categories.some((c) => c.id === a.id))];

  return (
    <div className={FLD}>
      <span className={LABEL}>Kategoria</span>
      <div className="flex flex-wrap gap-1.5">
        {/* contents: "+ Nowa" wraps together with the categories */}
        <ToggleGroup type="single" aria-label="Kategoria" value={value} onValueChange={(v) => v && onChange(v)} spacing={1.5} className="contents">
          {list.map((c) => (
            <ToggleGroupItem key={c.id} value={c.id} className={cn(DIALOG_CHIP, "max-w-full")}>
              <span className="truncate">{c.name}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Button
          id={NEW_CATEGORY_ID}
          type="button"
          variant="outline"
          aria-expanded={adding}
          className={cn(DIALOG_CHIP, "border-dashed text-[#52525b] shadow-none")}
          onClick={() => onAdding(true)}
        >
          + Nowa
        </Button>
      </div>
      {adding && (
        <CategoryForm
          categories={list}
          category={null}
          onSaved={(c) => {
            setAdded((prev) => [...prev, c]);
            onChange(c.id);
            onAdding(false);
          }}
          onCancel={() => onAdding(false)}
        />
      )}
    </div>
  );
}
