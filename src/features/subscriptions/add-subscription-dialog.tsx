"use client";

// Okno „Dodaj subskrypcję” (NWMain): Nazwa, Cena (zł), Cykl, Następne odnowienie i Kategoria. Zapis zakłada wiersz
// z Aktywna = tak. Pola tabeli bierzemy po typie (tytuł, Kwota cykliczna, Data odnowienia, pierwszy Wybór).
import * as React from "react";

import { Button, Chip, DatePicker, FormDialog, Segment, TextField, type IsoDate } from "@/components/controls";
import type { PageField } from "@/features/pages/fields";

// Do 7 cyfr i najwyżej 2 miejsca po przecinku albo kropce (bez „1e3”, „Infinity”, minusa); ten sam wzór co MSubAdd
const CENA = /^\d{1,7}([.,]\d{1,2})?$/;

export function AddSubscriptionDialog({
  fields,
  today,
  onClose,
  onSave,
}: {
  fields: PageField[];
  today: IsoDate;
  onClose: () => void;
  onSave: (values: Record<string, unknown>) => Promise<boolean>;
}) {
  const tytul = fields.find((f) => f.isTitle);
  const kwota = fields.find((f) => f.type === "recurring");
  const odnowienie = fields.find((f) => f.type === "renewal");
  const kategoria = fields.find((f) => f.type === "select");
  const aktywna = odnowienie ? fields.find((f) => f.id === odnowienie.config.active_field_id && f.type === "checkbox") : undefined;
  const opcje = kategoria?.config.options ?? [];

  const [nazwa, setNazwa] = React.useState("");
  const [cena, setCena] = React.useState("");
  const [cykl, setCykl] = React.useState<"month" | "year">("month");
  const [data, setData] = React.useState<IsoDate | null>(null);
  const [kat, setKat] = React.useState<string | null>(opcje[0]?.id ?? null);
  const [blad, setBlad] = React.useState<{ pole: "nazwa" | "cena"; tekst: string } | null>(null);
  const [zapisuje, setZapisuje] = React.useState(false);

  const zapisz = async () => {
    const czysta = cena.replace(/\s/g, "");
    const kwotaLiczba = CENA.test(czysta) ? Number(czysta.replace(",", ".")) : 0;
    if (!nazwa.trim()) return setBlad({ pole: "nazwa", tekst: "Podaj nazwę subskrypcji." });
    if (!(kwotaLiczba > 0)) return setBlad({ pole: "cena", tekst: "Podaj cenę większą od zera, np. 29,99." });
    const values: Record<string, unknown> = {};
    if (tytul) values[tytul.id] = nazwa.trim();
    if (kwota) values[kwota.id] = { amount: kwotaLiczba, cycle: cykl };
    if (odnowienie && data) values[odnowienie.id] = data;
    if (kategoria && kat) values[kategoria.id] = kat;
    if (aktywna) values[aktywna.id] = true;
    setZapisuje(true);
    const ok = await onSave(values);
    setZapisuje(false);
    if (ok) onClose();
  };

  return (
    <FormDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Dodaj subskrypcję"
      description="Odnowienie pokażemy w kalendarzu dzień wcześniej."
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Anuluj
          </Button>
          <Button variant="primary" size="sm" disabled={zapisuje} onClick={() => void zapisz()}>
            Dodaj
          </Button>
        </>
      }
    >
      <TextField
        label="Nazwa"
        placeholder="np. Netflix"
        value={nazwa}
        error={blad?.pole === "nazwa" ? blad.tekst : undefined}
        onChange={(e) => {
          setNazwa(e.target.value);
          setBlad(null);
        }}
      />
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Cena (zł)"
          inputMode="decimal"
          placeholder="0,00"
          value={cena}
          error={blad?.pole === "cena" ? blad.tekst : undefined}
          onChange={(e) => {
            setCena(e.target.value);
            setBlad(null);
          }}
        />
        <div className="flex flex-col gap-1.5 text-sm font-medium">
          Cykl
          <Segment
            ariaLabel="Cykl"
            value={cykl}
            onChange={setCykl}
            options={[
              { value: "month", label: "Miesięcznie" },
              { value: "year", label: "Rocznie" },
            ]}
          />
        </div>
      </div>
      {odnowienie && (
        <div className="flex flex-col gap-1.5 text-sm font-medium">
          Następne odnowienie
          <DatePicker ariaLabel="Następne odnowienie" value={data} onChange={setData} today={today} placeholder="dd.mm.rrrr" />
        </div>
      )}
      {opcje.length > 0 && (
        <div role="group" aria-label="Kategoria" className="flex flex-col gap-1.5 text-sm font-medium">
          Kategoria
          <div className="flex flex-wrap gap-1.5">
            {opcje.map((o) => (
              <Chip key={o.id} selected={kat === o.id} onClick={() => setKat(o.id)}>
                {o.label}
              </Chip>
            ))}
          </div>
        </div>
      )}
    </FormDialog>
  );
}
