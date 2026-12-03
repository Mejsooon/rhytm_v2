"use client";

import * as React from "react";
import { Plus, X } from "lucide-react";

import { FormDialog } from "@/components/controls";
import { cn } from "@/lib/utils";
import { FIELD_TYPE_META, PALETA, type FieldConfig, type FieldType } from "../../fields";
import type { PhoneTableApi } from "../page-table";

// Klasy z MNAddField: .mn-f (sekcja), .mn-lb (etykieta), .mn-in (pole 50 px), .mn-err, .af-g / .af-s (siatka typów),
// .pill.eq (opcja), .mn-ch (chip „+ Dodaj” 36 px), .mn-bp (przycisk 50 px)
const SEKCJA = "flex min-w-0 flex-col gap-1.5";
const ETYKIETA = "text-sm font-medium";
const POLE =
  "h-[50px] w-full rounded-[14px] border border-black/14 bg-white px-3.5 font-[inherit] text-base text-[#18181b] outline-none focus:border-[#6b9a78] focus:shadow-[0_0_0_3px_#e3ede5] aria-invalid:border-[#dc2626] aria-invalid:shadow-[0_0_0_3px_#fee2e2]";
const TYP =
  "flex cursor-pointer flex-col items-center gap-1.5 rounded-[14px] border border-black/10 bg-white px-1 py-3 font-[inherit] text-[13px] font-medium text-foreground aria-pressed:border-[#18181b] aria-pressed:shadow-[0_0_0_1px_#18181b]";
const OPCJA =
  "inline-flex h-[30px] items-center gap-1 rounded-md bg-[#f4f4f5] pr-1 pl-2.5 text-sm font-medium whitespace-nowrap text-[#52525b]";
// Pseudo-elementy poszerzają pole dotyku X i chipa do 44 px
const USUN_OPCJE =
  "relative grid size-5 cursor-pointer place-items-center rounded border-0 bg-transparent p-0 text-[#71717a] after:absolute after:-inset-3 after:content-['']";
const CHIP =
  "relative inline-flex h-9 flex-none cursor-pointer items-center gap-1.5 rounded-full border border-black/12 bg-white px-3.5 font-[inherit] text-sm font-medium whitespace-nowrap text-[#27272a] after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']";
const KOLKO =
  "relative grid size-[34px] flex-none cursor-pointer place-items-center rounded-full border border-black/10 bg-white p-0 text-foreground after:absolute after:-inset-[5px] after:content-['']";

// Typy z makiety, w jej kolejności; ikony jak na webie (FIELD_TYPE_META)
const TYPY: { type: FieldType; name: string }[] = [
  { type: "text", name: "Tekst" },
  { type: "number", name: "Liczba" },
  { type: "select", name: "Wybór" },
  { type: "date", name: "Data" },
  { type: "rating", name: "Ocena" },
  { type: "url", name: "Link" },
];

// Arkusz „Nowa kolumna” na telefonie (MNAddField.dc.html): nazwa, siatka typów, przy Wyborze opcje jako chipy
// z X i „+ Dodaj”. Zapis tą samą akcją co web (store.addField); opcje w formacie webu (id, etykieta, kolor
// z PALETA po kolei). Błąd zapisu (toast pokazuje magazyn) zostawia arkusz otwarty.
export function MAddField({
  open,
  api,
  onClose,
}: {
  open: boolean;
  api: Pick<PhoneTableApi, "fields" | "addField">;
  onClose: () => void;
}) {
  const [nazwa, setNazwa] = React.useState("");
  const [blad, setBlad] = React.useState<string | null>(null);
  const [typ, setTyp] = React.useState<FieldType>("text");
  const [opcje, setOpcje] = React.useState<string[]>([]);
  const [nowaOpcja, setNowaOpcja] = React.useState<string | null>(null);
  const [zapisuje, setZapisuje] = React.useState(false);
  // Każde otwarcie zaczyna od czystego formularza
  const [byloOtwarte, setByloOtwarte] = React.useState(open);
  if (byloOtwarte !== open) {
    setByloOtwarte(open);
    if (open) {
      setNazwa("");
      setBlad(null);
      setTyp("text");
      setOpcje([]);
      setNowaOpcja(null);
    }
  }

  function dopiszOpcje() {
    const etykieta = (nowaOpcja ?? "").trim();
    if (etykieta !== "" && !opcje.some((o) => o.toLowerCase() === etykieta.toLowerCase())) {
      setOpcje((l) => [...l, etykieta]);
    }
    setNowaOpcja(null);
  }

  async function dodaj() {
    if (zapisuje) return;
    const name = nazwa.trim();
    if (name === "") return setBlad("Podaj nazwę kolumny.");
    if (api.fields.some((f) => f.name.trim().toLowerCase() === name.toLowerCase())) {
      return setBlad("Kolumna o tej nazwie już jest.");
    }
    const config: FieldConfig = {};
    if (typ === "select") {
      config.options = opcje.map((label, i) => ({ id: crypto.randomUUID(), label, color: PALETA[i % PALETA.length] }));
    }
    setZapisuje(true);
    try {
      if (await api.addField({ name, type: typ, config })) onClose();
    } finally {
      setZapisuje(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title="Nowa kolumna"
      titleClassName="max-[799px]:text-[19px] max-[799px]:font-bold"
      phoneClose={false}
      headerAction={
        <button type="button" aria-label="Zamknij" onClick={onClose} className={cn(KOLKO, "min-[800px]:hidden")}>
          <X size={18} aria-hidden="true" />
        </button>
      }
    >
      <div className="flex flex-col gap-3.5 pb-[max(20px,env(safe-area-inset-bottom))]">
        <div className={SEKCJA}>
          <label htmlFor="nowa-kolumna-nazwa" className={ETYKIETA}>
            Nazwa kolumny
          </label>
          <input
            id="nowa-kolumna-nazwa"
            type="text"
            value={nazwa}
            maxLength={60}
            onChange={(e) => {
              setNazwa(e.target.value);
              setBlad(null);
            }}
            aria-invalid={blad ? true : undefined}
            aria-describedby={blad ? "nowa-kolumna-blad" : undefined}
            className={POLE}
          />
          {blad && (
            <p id="nowa-kolumna-blad" className="m-0 text-[13px] text-[#b91c1c]">
              {blad}
            </p>
          )}
        </div>

        <div className={SEKCJA}>
          <span className={ETYKIETA}>Typ</span>
          <div role="group" aria-label="Typ" className="grid grid-cols-3 gap-2">
            {TYPY.map((t) => {
              const Ikona = FIELD_TYPE_META[t.type].Icon;
              return (
                <button key={t.type} type="button" aria-pressed={typ === t.type} onClick={() => setTyp(t.type)} className={TYP}>
                  <Ikona size={20} aria-hidden="true" />
                  {t.name}
                </button>
              );
            })}
          </div>
        </div>

        {typ === "select" && (
          <div className={SEKCJA}>
            <span className={ETYKIETA}>Opcje</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {opcje.map((o) => (
                <span key={o} className={OPCJA}>
                  {o}
                  <button
                    type="button"
                    aria-label={`Usuń opcję ${o}`}
                    onClick={() => setOpcje((l) => l.filter((x) => x !== o))}
                    className={USUN_OPCJE}
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </span>
              ))}
              {nowaOpcja === null ? (
                <button type="button" onClick={() => setNowaOpcja("")} className={CHIP}>
                  <Plus size={14} aria-hidden="true" />
                  Dodaj
                </button>
              ) : (
                <input
                  type="text"
                  value={nowaOpcja}
                  onChange={(e) => setNowaOpcja(e.target.value)}
                  onBlur={dopiszOpcje}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      dopiszOpcje();
                    }
                  }}
                  placeholder="Nowa opcja"
                  aria-label="Nowa opcja"
                  // Pole pojawia się po stuknięciu „+ Dodaj”
                  autoFocus
                  className="h-9 w-[140px] rounded-full border border-black/14 bg-white px-3.5 font-[inherit] text-base outline-none focus:border-[#6b9a78] focus:shadow-[0_0_0_3px_#e3ede5]"
                />
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          disabled={zapisuje}
          onClick={() => void dodaj()}
          className="inline-flex h-[50px] w-full cursor-pointer items-center justify-center rounded-[14px] border-0 bg-[#18181b] px-[18px] font-[inherit] text-base font-semibold whitespace-nowrap text-white disabled:cursor-not-allowed disabled:bg-[#e4e4e7] disabled:text-[#a1a1aa]"
        >
          Dodaj kolumnę
        </button>
      </div>
    </FormDialog>
  );
}
