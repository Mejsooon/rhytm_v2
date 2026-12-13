"use client";

// Kategoria wpisu (CMPasswords .chips, .gf): wybór z „+ Nowa” w oknie hasła i formularz nazwy, wspólny z oknem „Kategorie”
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CHIP_OKNA, ETYKIETA } from "@/features/learn/genres-dialog";
import { FERR, FLD, POLE, useSave } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { saveCategory } from "./category-actions";
import type { Category } from "./model";

export const ID_NOWA_KATEGORIA = "ph-nowa-kategoria";

// Wpisana, ale niedodana nazwa przepadłaby przy zapisie wpisu; true = fokus poszedł do jej pola
export function focusUnsavedCategory() {
  const pole = document.getElementById("ct-n");
  if (!(pole instanceof HTMLInputElement) || pole.value.trim() === "") return false;
  pole.focus();
  return true;
}

export function CategoryForm({
  categories,
  category,
  onSaved,
  onCancel,
}: {
  categories: Category[];
  // null = nowa
  category: Category | null;
  // before: nazwa sprzed zmiany do „Cofnij”
  onSaved: (c: Category, before?: Category) => void;
  onCancel: () => void;
}) {
  const [nazwa, setNazwa] = useState(category?.name ?? "");
  const [proba, setProba] = useState(false);
  const [bladSerwera, setBladSerwera] = useState("");
  const { pending, zapisz: wyslij } = useSave();

  const wpisana = nazwa.trim();
  const mala = wpisana.toLowerCase();
  const bladNazwy =
    wpisana === ""
      ? "Wpisz nazwę kategorii."
      : mala === "wszystkie" || categories.some((c) => c.id !== category?.id && c.name.trim().toLowerCase() === mala)
        ? "Taka kategoria już jest."
        : "";
  const blad = (proba && bladNazwy) || bladSerwera;

  async function zapisz() {
    setProba(true);
    if (bladNazwy) return document.getElementById("ct-n")?.focus();
    setBladSerwera("");
    const w = await wyslij(() => saveCategory({ id: category?.id ?? null, name: wpisana }));
    if (!w) return;
    if (!w.ok) return setBladSerwera(w.message);
    const id = category?.id ?? ("id" in w ? w.id : undefined);
    if (id !== undefined) onSaved({ id, name: wpisana }, "before" in w ? w.before : undefined);
  }

  return (
    <div className="flex flex-none flex-col gap-2.5 rounded-[8px] border border-black/[.07] bg-[#fafaf8] p-3">
      <div className={FLD}>
        <label htmlFor="ct-n" className={ETYKIETA}>
          {category ? "Nazwa kategorii" : "Nowa kategoria"}
        </label>
        <Input
          id="ct-n"
          autoFocus
          autoComplete="off"
          maxLength={30}
          placeholder="np. Bankowość"
          value={nazwa}
          aria-invalid={blad !== ""}
          aria-describedby={blad ? "ct-blad ct-h" : "ct-h"}
          onChange={(e) => setNazwa(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            // Enter w oknie hasła zapisałby cały wpis
            e.stopPropagation();
            void zapisz();
          }}
          className={cn(POLE, "bg-white font-sans")}
        />
        {blad && (
          <span id="ct-blad" role="alert" className={FERR}>
            {blad}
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
        <Button size="sm" className="text-[13.5px]" disabled={pending} onClick={() => void zapisz()}>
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
  // Otwarty formularz „Nowa kategoria”; stan trzyma okno, bo Escape najpierw zamyka formularz
  adding: boolean;
  onAdding: (v: boolean) => void;
}) {
  // Kategoria dodana w tym oknie, zanim przyjdzie z serwera
  const [dodane, setDodane] = useState<Category[]>([]);
  const lista = [...categories, ...dodane.filter((d) => !categories.some((c) => c.id === d.id))];

  return (
    <div className={FLD}>
      <span className={ETYKIETA}>Kategoria</span>
      <div className="flex flex-wrap gap-1.5">
        {/* contents: „+ Nowa” zawija się razem z kategoriami */}
        <ToggleGroup type="single" aria-label="Kategoria" value={value} onValueChange={(v) => v && onChange(v)} spacing={1.5} className="contents">
          {lista.map((c) => (
            <ToggleGroupItem key={c.id} value={c.id} className={cn(CHIP_OKNA, "max-w-full")}>
              <span className="truncate">{c.name}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Button
          id={ID_NOWA_KATEGORIA}
          type="button"
          variant="outline"
          aria-expanded={adding}
          className={cn(CHIP_OKNA, "border-dashed text-[#52525b] shadow-none")}
          onClick={() => onAdding(true)}
        >
          + Nowa
        </Button>
      </div>
      {adding && (
        <CategoryForm
          categories={lista}
          category={null}
          onSaved={(c) => {
            setDodane((d) => [...d, c]);
            onChange(c.id);
            onAdding(false);
          }}
          onCancel={() => onAdding(false)}
        />
      )}
    </div>
  );
}
