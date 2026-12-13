"use client";

// Okno zakresu zmiany: tylko to wystąpienie / to i następne / wszystkie.
// Używane przy edycji, przeciąganiu i usuwaniu wystąpienia bloku cyklicznego.
// shadcn Dialog z RadioGroup w kartach wg CMCalendar open="scope".
import { useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button as UiButton } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";
import type { Scope } from "./scope";
import { weekdayOf } from "./view-range";

// .opt / .rd z CMCalendar (jak w MoveDialog): karta-opcja, zaznaczona = zielona ramka i tło
export const OPT =
  "flex w-full cursor-pointer items-start gap-3 rounded-[8px] border border-black/[.07] bg-white px-3.5 py-3 text-left text-foreground hover:border-[#c4c4cc] has-focus-visible:shadow-focus has-disabled:cursor-not-allowed has-disabled:opacity-[.64] has-data-[state=checked]:border-[#18181b]";
export const RD =
  "mt-0.5 size-4 border-[1.5px] border-[#a1a1aa] bg-white shadow-none focus-visible:ring-0 disabled:opacity-100 data-[state=checked]:border-[5px] data-[state=checked]:border-[#3f7350] [&_svg]:hidden";
const DNI_WEB = ["", "pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];
const MIESIACE = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];

export function ScopeDialog({
  subtitle,
  date,
  timeLabel,
  intent = "edit",
  disableThis,
  disableFollowing,
  disableAll,
  note,
  error,
  pending = false,
  onPick,
  onCancel,
}: {
  // Podtytuł, np. „rhytm — kod” · co tydzień we wtorki
  subtitle: string;
  // Data wystąpienia (oryginalna) i jego godziny „10:00–12:30” do opisów opcji
  date: IsoDate;
  timeLabel: string;
  // „move”: przeciągnięcie bloku w siatce (tylko web)
  intent?: "edit" | "delete" | "move";
  // Powód, dla którego „Tylko to wystąpienie” jest niedostępne (wyjątki nie przechowują kategorii,
  // notatki ani przypomnienia)
  disableThis?: string;
  // Powód, dla którego „To i następne” jest niedostępne (zmiana dnia poza pierwszym wystąpieniem)
  disableFollowing?: string;
  // Powód, dla którego „Wszystkie wystąpienia” jest niedostępne (zmiana dnia serii codziennej
  // albo dni roboczych)
  disableAll?: string;
  // Dodatkowa podpowiedź o skutku zmiany (np. projekt dolicza minione bloki)
  note?: string;
  error?: string;
  pending?: boolean;
  onPick: (scope: Scope) => void;
  onCancel: () => void;
}) {
  // Domyślnie pierwsza dostępna opcja
  const [wybrany, setWybrany] = useState<Scope>(
    !disableThis ? "this" : !disableFollowing ? "following" : "all",
  );
  const wszystkieWylaczone = Boolean(
    disableThis && disableFollowing && disableAll,
  );

  // „wt 17.11” z daty i dnia tygodnia
  const [, miesiac, dzien] = date.split("-");
  const dniTygodnia = ["nd", "pn", "wt", "śr", "cz", "pt", "sb"];
  const dzienTygodnia = dniTygodnia[new Date(`${date}T12:00:00Z`).getUTCDay()];
  const krotko = `${Number(dzien)}.${miesiac}`;

  const opcje: {
    value: Scope;
    tytul: string;
    opis: string;
    wylaczona: boolean;
  }[] = [
    {
      value: "this",
      tytul: "Tylko to wystąpienie",
      opis: `${dzienTygodnia} ${krotko} · ${timeLabel}. Inne tygodnie zostają bez zmian.`,
      wylaczona: Boolean(disableThis),
    },
    {
      value: "following",
      tytul: "To i następne",
      opis: `Od ${krotko} w przód. Wcześniejsze wystąpienia zostają.`,
      wylaczona: Boolean(disableFollowing),
    },
    {
      value: "all",
      tytul: "Wszystkie wystąpienia",
      opis:
        intent === "delete"
          ? "Usunie całą serię, także przeszłe tygodnie."
          : "Zmieni całą serię, także przeszłe tygodnie.",
      wylaczona: Boolean(disableAll),
    },
  ];

  // Podpowiedzi bez powtórzeń (ta sama może dotyczyć dwóch opcji)
  const podpowiedzi = [
    ...new Set([disableThis, disableFollowing, disableAll].filter(Boolean)),
  ];

  // „wt. 17 lis” jak dayTxt z makiety
  const dzienMiesiaca = `${Number(dzien)} ${MIESIACE[Number(miesiac) - 1]}`;
  const opisy: Record<Scope, string> = {
    this: `${DNI_WEB[weekdayOf(date)]} ${dzienMiesiaca}`,
    following: `od ${dzienMiesiaca} w przód`,
    all: "także te wcześniejsze",
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="flex max-h-[calc(100vh-48px)] w-[min(540px,calc(100vw-32px))] flex-col gap-0 rounded-[10px] border-black/[.07] p-0 text-sm shadow-[0_10px_15px_-3px_rgba(0,0,0,.1),0_4px_6px_-4px_rgba(0,0,0,.1)] sm:max-w-none">
        <div className="flex-none px-5 pt-5 pr-14 pb-1">
          <DialogTitle className="m-0 mb-0.5 text-lg leading-6 tracking-[-.01em]">
            {intent === "delete"
              ? "Usunąć blok cykliczny?"
              : intent === "move"
                ? "Przenieść blok cykliczny?"
                : "Zapisać zmianę w bloku cyklicznym?"}
          </DialogTitle>
          <DialogPrimitive.Description className="m-0 text-[13px] leading-[18px] text-[#52525b]">
            {subtitle}
          </DialogPrimitive.Description>
        </div>
        <div className="flex min-h-0 flex-col gap-2 overflow-y-auto px-5 py-3.5">
          <RadioGroup
            aria-label="Których wystąpień dotyczy"
            value={wybrany}
            onValueChange={(v) => setWybrany(v as Scope)}
            className="flex flex-col gap-2"
          >
            {opcje.map((o) => (
              <label key={o.value} className={OPT}>
                <RadioGroupItem value={o.value} disabled={o.wylaczona} className={RD} />
                <span>
                  <b className="block font-medium">{o.tytul}</b>{" "}
                  <span className="mt-px block text-xs leading-4 text-[#71717a]">{opisy[o.value]}</span>
                </span>
              </label>
            ))}
          </RadioGroup>
          {podpowiedzi.map((p) => (
            <p key={p} className="m-0 text-xs text-[#52525b]">
              {p}
            </p>
          ))}
          {note && <span className="text-xs text-[#52525b]">{note}</span>}
          {/* Makieta obiecuje, że zadania nie przepadają; akcje je usuwają, więc zostaje prawdziwy opis */}
          <span className="text-xs text-[#52525b]">
            {intent === "delete"
              ? "Zadania z usuniętych wystąpień zostaną usunięte razem z nimi."
              : "Zadania z wystąpień, które znikną ze zmienionej serii, zostaną usunięte."}
          </span>
        </div>
        <div className="flex flex-none flex-wrap items-center justify-end gap-2 border-t border-black/[.07] px-5 py-3.5">
          {error && (
            <p role="alert" className="mr-auto text-xs text-destructive-foreground">
              {error}
            </p>
          )}
          <UiButton
            type="button"
            variant="outline"
            onClick={onCancel}
            className="h-9 rounded-[6px] border-black/10 bg-white px-4 shadow-xs hover:bg-[#f4f4f5] hover:text-foreground"
          >
            Anuluj
          </UiButton>
          <UiButton
            type="button"
            variant={intent === "delete" ? "destructive" : "default"}
            disabled={pending || wszystkieWylaczone}
            onClick={() => onPick(wybrany)}
            className={cn(
              "h-9 rounded-[6px] px-4",
              intent === "delete" ? "bg-[#b42318] hover:bg-[#9b1c13]" : "hover:bg-[#27272a]",
            )}
          >
            {intent === "delete" ? "Usuń" : intent === "move" ? "Przenieś" : "Zapisz"}
          </UiButton>
        </div>
      </DialogContent>
    </Dialog>
  );
}
