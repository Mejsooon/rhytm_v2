"use client";

// Okno zakresu zmiany: tylko to wystąpienie / to i następne / wszystkie.
// Używane przy edycji, przeciąganiu i usuwaniu wystąpienia bloku cyklicznego.
// Web: shadcn Dialog z RadioGroup w kartach wg CMCalendar open="scope".
// Telefon (`tel`, < 800 px) bez zmian wg CMScopeSheet.dc.html: arkusz od dołu bez ✕, tytuł 20 px z podtytułem,
// jedna karta z wierszami-radio 64 px i stopka w dwóch kolumnach (to samo drzewo DOM, różnice w klasach).
import { useState } from "react";
import { InfoIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";

import { Button, FormDialog } from "@/components/controls";
import type { IsoDate } from "@/components/controls/calendar-math";
import { Button as UiButton } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";
import type { Scope } from "./scope";
import { weekdayOf } from "./view-range";

// .opt / .rd z CMCalendar (jak w MoveDialog): karta-opcja, zaznaczona = zielona ramka i tło
const OPT =
  "flex w-full cursor-pointer items-start gap-3 rounded-[12px] border border-[#e4e4e7] bg-white px-3.5 py-3 text-left text-foreground hover:border-[#c4c4cc] has-focus-visible:shadow-focus has-disabled:cursor-not-allowed has-disabled:opacity-[.64] has-data-[state=checked]:border-[#3f7350] has-data-[state=checked]:bg-[#f6faf7] has-data-[state=checked]:shadow-[0_0_0_1px_#3f7350]";
const RD =
  "mt-0.5 size-4 border-[1.5px] border-[#a1a1aa] bg-white shadow-none focus-visible:ring-0 disabled:opacity-100 data-[state=checked]:border-[5px] data-[state=checked]:border-[#3f7350] [&_svg]:hidden";
const DNI_WEB = ["", "pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];
const MIESIACE = ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"];

export function ScopeDialog({
  subtitle,
  date,
  timeLabel,
  intent = "edit",
  tel = false,
  disableThis,
  disableFollowing,
  disableAll,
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
  // Telefon: arkusz wg CMScopeSheet (wołają go MBlockSheet i DeleteBlockDialog na telefonie)
  tel?: boolean;
  // Powód, dla którego „Tylko to wystąpienie” jest niedostępne (wyjątki nie przechowują kategorii,
  // notatki ani przypomnienia)
  disableThis?: string;
  // Powód, dla którego „To i następne” jest niedostępne (zmiana dnia poza pierwszym wystąpieniem)
  disableFollowing?: string;
  // Powód, dla którego „Wszystkie wystąpienia” jest niedostępne (zmiana dnia serii codziennej
  // albo dni roboczych)
  disableAll?: string;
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

  if (!tel) {
    // „wt. 17 lis” jak dayTxt z makiety
    const dzienMiesiaca = `${Number(dzien)} ${MIESIACE[Number(miesiac) - 1]}`;
    const opisy: Record<Scope, string> = {
      this: `${DNI_WEB[weekdayOf(date)]} ${dzienMiesiaca}`,
      following: `od ${dzienMiesiaca} w przód`,
      all: "także te wcześniejsze",
    };
    return (
      <Dialog open onOpenChange={(o) => !o && onCancel()}>
        <DialogContent className="flex max-h-[calc(100vh-48px)] w-[min(540px,calc(100vw-32px))] flex-col gap-0 rounded-2xl border-[#e4e4e7] p-0 text-sm shadow-[0_24px_60px_rgba(9,9,11,.25)] sm:max-w-none">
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
            {/* Makieta obiecuje, że zadania nie przepadają; akcje je usuwają, więc zostaje prawdziwy opis */}
            <span className="text-xs text-[#52525b]">
              {intent === "delete"
                ? "Zadania z usuniętych wystąpień zostaną usunięte razem z nimi."
                : "Zadania z wystąpień, które znikną ze zmienionej serii, zostaną usunięte."}
            </span>
          </div>
          <div className="flex flex-none flex-wrap items-center justify-end gap-2 border-t border-[#f0f0f2] px-5 py-3.5">
            {error && (
              <p role="alert" className="mr-auto text-xs text-destructive-foreground">
                {error}
              </p>
            )}
            <UiButton
              type="button"
              variant="outline"
              onClick={onCancel}
              className="h-[34px] rounded-[8px] border-[#e4e4e7] bg-white px-3 shadow-none hover:bg-[#f4f4f5] hover:text-foreground"
            >
              Anuluj
            </UiButton>
            <UiButton
              type="button"
              variant={intent === "delete" ? "destructive" : "default"}
              disabled={pending || wszystkieWylaczone}
              onClick={() => onPick(wybrany)}
              className={cn(
                "h-[34px] rounded-[8px] px-3",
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

  return (
    <FormDialog
      open
      onOpenChange={(otwarte) => !otwarte && onCancel()}
      title={
        intent === "delete"
          ? "Usuwasz blok, który się powtarza"
          : "Zmieniasz blok, który się powtarza"
      }
      description={subtitle}
      phoneClose={false}
      // Telefon: tytuł 20 px, podtytuł widoczny (muted, cyfry tabelaryczne), stopka w 2 kolumnach bez tła
      titleClassName="max-[799px]:h-auto max-[799px]:text-xl"
      descriptionClassName="max-[799px]:mt-1 max-[799px]:block max-[799px]:text-[13px] max-[799px]:tabular-nums"
      footerClassName="max-[799px]:grid max-[799px]:grid-cols-2 max-[799px]:gap-2.5 max-[799px]:border-t-0 max-[799px]:bg-transparent max-[799px]:px-5 max-[799px]:pt-0 max-[799px]:pb-[max(20px,env(safe-area-inset-bottom))]"
      footer={
        <>
          {error && (
            <p
              role="alert"
              className="mr-auto text-xs text-destructive-foreground max-[799px]:col-span-2"
            >
              {error}
            </p>
          )}
          {/* Telefon: „Anuluj” jak .btn z makiety (biały, z ramką) */}
          <Button
            variant="ghost"
            onClick={onCancel}
            className="max-[799px]:border-input max-[799px]:bg-white max-[799px]:shadow-btn"
          >
            Anuluj
          </Button>
          <Button
            variant={intent === "delete" ? "destructive" : "primary"}
            disabled={pending || wszystkieWylaczone}
            onClick={() => onPick(wybrany)}
          >
            {intent === "delete" ? "Usuń" : "Zapisz zmianę"}
          </Button>
        </>
      }
    >
      <div
        role="radiogroup"
        aria-label="Zakres zmiany"
        className="flex flex-col gap-2 max-[799px]:gap-0 max-[799px]:overflow-hidden max-[799px]:rounded-xl max-[799px]:border max-[799px]:border-border max-[799px]:bg-white max-[799px]:shadow-card"
      >
        {opcje.map((o) => (
          // Karta opcji jak w CScopeDialog.dc.html: 12 px promienia, wybrana z ciemniejszą obwódką;
          // telefon: wiersz m-row 64 px w jednej karcie, bez wyróżnienia wybranej (zaznacza ją radio)
          <label
            key={o.value}
            className={cn(
              "flex items-start gap-3 rounded-lg border bg-clip-padding px-3.5 py-3 max-[799px]:min-h-16 max-[799px]:rounded-none max-[799px]:border-x-0 max-[799px]:border-t-0 max-[799px]:border-b max-[799px]:border-border max-[799px]:bg-transparent max-[799px]:px-4 max-[799px]:shadow-none max-[799px]:last:border-b-0",
              o.wylaczona
                ? "cursor-not-allowed opacity-[.64]"
                : "cursor-pointer",
              wybrany === o.value
                ? "border-black/[.24] bg-black/[.025] shadow-[0_0_0_1px_rgba(0,0,0,.12)]"
                : "border-input bg-white shadow-xs",
            )}
          >
            {/* Radio z coss.css: 16 px, zaznaczone = obwódka 5 px w kolorze primary */}
            <input
              type="radio"
              name="zakres"
              checked={wybrany === o.value}
              disabled={o.wylaczona}
              onChange={() => setWybrany(o.value)}
              className="m-0 mt-0.5 size-4 flex-none cursor-pointer appearance-none rounded-full border border-field-border bg-white shadow-xs outline-none checked:border-[5px] checked:border-primary focus-visible:shadow-focus disabled:cursor-not-allowed"
            />
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{o.tytul}</span>
              <span className="text-[13px] text-muted-foreground max-[799px]:text-xs">
                {o.opis}
              </span>
            </span>
          </label>
        ))}
      </div>
      {podpowiedzi.map((p) => (
        <p key={p} className="m-0 text-xs text-muted-foreground">
          {p}
        </p>
      ))}
      {/* .alert.info z makiety: niebieska ramka i ikona (web); na telefonie zwykła podpowiedź jak dotąd */}
      <p className="m-0 flex items-start gap-2.5 rounded-lg border border-info-border bg-info/[.04] px-3.5 py-3 text-[13px] max-[799px]:border-0 max-[799px]:bg-transparent max-[799px]:p-0 max-[799px]:text-xs max-[799px]:text-muted-foreground">
        <InfoIcon
          aria-hidden="true"
          className="mt-px size-4 flex-none text-info max-[799px]:hidden"
        />
        {intent === "delete" ? (
          <>
            <span className="max-[799px]:hidden">
              Zadania z usuniętych wystąpień zostaną usunięte razem z nimi.
            </span>
            {/* Telefon: tekst z CMScopeSheet / CMDeleteBlock */}
            <span className="hidden max-[799px]:inline">
              Usunięte wystąpienia znikną razem z zadaniami.
            </span>
          </>
        ) : (
          "Zadania z wystąpień, które znikną ze zmienionej serii, zostaną usunięte."
        )}
      </p>
    </FormDialog>
  );
}
