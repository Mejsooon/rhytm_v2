"use client";

// Obszar projektu (CMProjects .chips, .gf): wybór z „+ Nowy” w oknach projektu i formularz nazwy, wspólny z oknem „Obszary”
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CHIP_OKNA, ETYKIETA } from "@/features/learn/genres-dialog";
import { FERR, FLD, POLE, useSave } from "@/features/sport/sport-dialog";
import { cn } from "@/lib/utils";
import { saveArea } from "./area-actions";
import type { Area } from "./model";
import { areaInputSchema, ZAJETY_OBSZAR } from "./schemas";

export const ID_NOWY_OBSZAR = "pj-nowy-obszar";

// Wpisana, ale niedodana nazwa przepadłaby przy zapisie projektu; true = fokus poszedł do jej pola
export function focusUnsavedArea() {
  const pole = document.getElementById("ar-n");
  if (!(pole instanceof HTMLInputElement) || pole.value.trim() === "") return false;
  pole.focus();
  return true;
}

export function AreaForm({
  areas,
  area,
  onSaved,
  onCancel,
}: {
  areas: Area[];
  // null = nowy
  area: Area | null;
  // before: nazwa sprzed zmiany do „Cofnij”
  onSaved: (a: Area, before?: Area) => void;
  onCancel: () => void;
}) {
  const [nazwa, setNazwa] = useState(area?.name ?? "");
  const [proba, setProba] = useState(false);
  const [bladSerwera, setBladSerwera] = useState("");
  const { pending, zapisz: wyslij } = useSave();

  const wpisana = nazwa.trim();
  const zajeta = areas.some((a) => a.id !== area?.id && a.name.toLowerCase() === wpisana.toLowerCase());
  const bladNazwy = areaInputSchema.shape.name.safeParse(nazwa).error?.issues[0].message ?? (zajeta ? ZAJETY_OBSZAR : "");
  const blad = (proba && bladNazwy) || bladSerwera;

  async function zapisz() {
    setProba(true);
    if (bladNazwy) return document.getElementById("ar-n")?.focus();
    setBladSerwera("");
    const w = await wyslij(() => saveArea({ id: area?.id ?? null, name: wpisana }));
    if (!w) return;
    if (!w.ok) return setBladSerwera(w.message);
    const id = area?.id ?? ("id" in w ? w.id : undefined);
    if (id !== undefined) onSaved({ id, name: wpisana }, "before" in w ? w.before : undefined);
  }

  return (
    <div className="flex flex-none flex-col gap-2.5 rounded-[8px] border border-black/[.07] bg-[#fafaf8] p-3">
      <div className={FLD}>
        <label htmlFor="ar-n" className={ETYKIETA}>
          {area ? "Nazwa obszaru" : "Nowy obszar"}
        </label>
        <Input
          id="ar-n"
          autoFocus
          autoComplete="off"
          maxLength={30}
          placeholder="np. Wolontariat"
          value={nazwa}
          aria-invalid={blad !== ""}
          aria-describedby={blad ? "ar-blad" : undefined}
          onChange={(e) => setNazwa(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            // Enter w oknie projektu zapisałby cały projekt
            e.stopPropagation();
            void zapisz();
          }}
          className={cn(POLE, "bg-white font-sans")}
        />
        {blad && (
          <span id="ar-blad" role="alert" className={FERR}>
            {blad}
          </span>
        )}
      </div>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" className="border-black/10 bg-white text-[13.5px]" disabled={pending} onClick={onCancel}>
          Anuluj
        </Button>
        <Button size="sm" className="text-[13.5px]" disabled={pending} onClick={() => void zapisz()}>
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
  // Otwarty formularz „Nowy obszar”; stan trzyma okno, bo Escape najpierw zamyka formularz
  adding: boolean;
  onAdding: (v: boolean) => void;
}) {
  // Obszar dodany w tym oknie, zanim przyjdzie z serwera
  const [dodane, setDodane] = useState<Area[]>([]);
  const lista = [...areas, ...dodane.filter((d) => !areas.some((a) => a.id === d.id))];

  return (
    <div className={FLD}>
      <span className={ETYKIETA}>Obszar</span>
      <div className="flex flex-wrap gap-1.5">
        {/* contents: „+ Nowy” zawija się razem z obszarami */}
        <ToggleGroup type="single" aria-label="Obszar projektu" value={value} onValueChange={(v) => v && onChange(v)} spacing={1.5} className="contents">
          {lista.map((a) => (
            <ToggleGroupItem key={a.id} value={a.id} className={cn(CHIP_OKNA, "max-w-full")}>
              <span className="truncate">{a.name}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Button
          id={ID_NOWY_OBSZAR}
          type="button"
          variant="outline"
          aria-expanded={adding}
          className={cn(CHIP_OKNA, "border-dashed text-[#52525b] shadow-none")}
          onClick={() => onAdding(true)}
        >
          + Nowy
        </Button>
      </div>
      {adding && (
        <AreaForm
          areas={lista}
          area={null}
          onSaved={(a) => {
            setDodane((d) => [...d, a]);
            onChange(a.id);
            onAdding(false);
          }}
          onCancel={() => onAdding(false)}
        />
      )}
    </div>
  );
}
