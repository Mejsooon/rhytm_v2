"use client";

// Arkusz „Nowa subskrypcja” na telefonie (MNSubAdd.dc.html): Nazwa, Cena z „zł”, Cykl, karta z wierszami
// Następne odnowienie, Kategoria i Przypomnienie, przycisk „Dodaj subskrypcję”. Zapis jak w AddSubscriptionDialog:
// wartości po polach tabeli (tytuł, Kwota cykliczna, Data odnowienia, pierwszy Wybór) i Aktywna = tak.
import * as React from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

import { Chip, DatePicker, FormDialog, Segment, type IsoDate } from "@/components/controls";
import type { PageField } from "@/features/pages/fields";
import { cn } from "@/lib/utils";

// Do 7 cyfr i najwyżej 2 miejsca po przecinku albo kropce (bez „1e3”, „Infinity”, minusa)
const CENA = /^\d{1,7}([.,]\d{1,2})?$/;

export function MSubAdd({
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
  const [wyborKat, setWyborKat] = React.useState(false);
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

  // Pole .mn-in z makiety: 50 px, promień 14 px, czerwona ramka przy błędzie
  const pole = (
    id: string,
    etykieta: string,
    wartosc: string,
    ustaw: (v: string) => void,
    rodzaj: "nazwa" | "cena",
    sufiks?: string,
  ) => (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {etykieta}
      </label>
      <div
        className={cn(
          "flex h-[50px] w-full items-center gap-2.5 rounded-[14px] border border-black/14 bg-white px-3.5 text-base focus-within:border-[#6b9a78] focus-within:shadow-[0_0_0_3px_#e3ede5]",
          blad?.pole === rodzaj && "border-[#dc2626] shadow-[0_0_0_3px_#fee2e2]",
        )}
      >
        <input
          id={id}
          type="text"
          inputMode={rodzaj === "cena" ? "decimal" : undefined}
          placeholder={rodzaj === "cena" ? "0,00" : "np. Netflix"}
          value={wartosc}
          aria-invalid={blad?.pole === rodzaj ? true : undefined}
          aria-describedby={blad?.pole === rodzaj ? `${id}-blad` : undefined}
          onChange={(e) => {
            ustaw(e.target.value);
            setBlad(null);
          }}
          className="h-full w-0 min-w-0 flex-1 border-0 bg-transparent p-0 font-[inherit] text-base text-[#18181b] outline-none"
        />
        {sufiks && <span className="text-[13px] text-[#6b6b73]">{sufiks}</span>}
      </div>
      {blad?.pole === rodzaj && (
        <p id={`${id}-blad`} className="m-0 text-[13px] text-[#b91c1c]">
          {blad.tekst}
        </p>
      )}
    </div>
  );

  const etykietaKat = opcje.find((o) => o.id === kat)?.label ?? "—";
  const wiersz = "flex min-h-14 w-full items-center gap-3 border-0 border-b border-black/6 bg-white px-3.5 py-2.5 text-left font-[inherit] text-inherit last:border-b-0";

  return (
    <FormDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Nowa subskrypcja"
      titleClassName="max-[799px]:text-[19px] max-[799px]:font-bold"
    >
      {pole("sub-nazwa", "Nazwa", nazwa, setNazwa, "nazwa")}
      {pole("sub-cena", "Cena", cena, setCena, "cena", "zł")}
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Cykl</span>
        <Segment
          ariaLabel="Cykl"
          fill
          value={cykl}
          onChange={setCykl}
          options={[
            { value: "month", label: "Co miesiąc" },
            { value: "year", label: "Co rok" },
          ]}
        />
      </div>

      {/* .mn-grp z wierszami .mn-r */}
      <div className="overflow-hidden rounded-2xl border border-black/8 bg-white">
        {odnowienie && (
          <div className={wiersz}>
            <b className="flex-1 text-[15px] font-medium">Następne odnowienie</b>
            <DatePicker ariaLabel="Następne odnowienie" value={data} onChange={setData} today={today} placeholder="—" variant="bare" />
          </div>
        )}
        {opcje.length > 0 && (
          <>
            <button
              type="button"
              aria-label={`Kategoria: ${etykietaKat}`}
              aria-expanded={wyborKat}
              onClick={() => setWyborKat(!wyborKat)}
              className={cn(wiersz, "cursor-pointer")}
            >
              <b className="flex-1 text-[15px] font-medium">Kategoria</b>
              <span className="flex items-center gap-1 text-sm whitespace-nowrap text-[#6b6b73]">
                {etykietaKat}
                {wyborKat ? (
                  <ChevronDown size={18} aria-hidden="true" className="text-[#a1a1aa]" />
                ) : (
                  <ChevronRight size={18} aria-hidden="true" className="text-[#a1a1aa]" />
                )}
              </span>
            </button>
            {wyborKat && (
              <div role="group" aria-label="Kategoria" className="flex flex-wrap gap-1.5 border-b border-black/6 px-3.5 py-2.5">
                {opcje.map((o) => (
                  <Chip
                    key={o.id}
                    selected={kat === o.id}
                    onClick={() => {
                      setKat(o.id);
                      setWyborKat(false);
                    }}
                  >
                    {o.label}
                  </Chip>
                ))}
              </div>
            )}
          </>
        )}
        {/* Bez edycji: kalendarz pokazuje odnowienie zawsze dzień wcześniej */}
        <div className={wiersz}>
          <b className="flex-1 text-[15px] font-medium">Przypomnienie</b>
          <span className="text-sm whitespace-nowrap text-[#6b6b73]">dzień wcześniej</span>
        </div>
      </div>

      <button
        type="button"
        disabled={zapisuje}
        onClick={() => void zapisz()}
        className="inline-flex h-[50px] w-full cursor-pointer items-center justify-center rounded-[14px] border-0 bg-[#18181b] font-[inherit] text-base font-semibold text-white disabled:bg-[#e4e4e7] disabled:text-[#a1a1aa]"
      >
        Dodaj subskrypcję
      </button>
    </FormDialog>
  );
}
