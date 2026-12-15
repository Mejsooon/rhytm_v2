"use client";

// Dymek odnowienia subskrypcji wg CMCalendar.dc.html (open="renewal"): plakietka „Odnowienie”, nazwa,
// termin, lista Kwota / Cykl / Następne odnowienie / kategoria, dopisek o module Pieniądze
// i stopka „Otwórz w Subskrypcjach” / „Ukryj odnowienia”. Tylko podgląd: odnowienia nie da się edytować w kalendarzu.
// Kotwiczenie jak w BlockPopover (Radix Popover przy klikniętym wpisie); Esc, „Zamknij” i klik obok zamykają.
import { useEffect, useRef } from "react";
import Link from "next/link";
import { X } from "lucide-react";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import { formatMoney } from "@/features/pages/fields";
import type { RenewalItem } from "./load-calendar";
import { addDays, weekdayOf } from "./view-range";

// Termin jak w makiecie: „sobota, 21 listopada”, a jutro „jutro, śr. 18 listopada”
const DNI = [
  "",
  "poniedziałek",
  "wtorek",
  "środa",
  "czwartek",
  "piątek",
  "sobota",
  "niedziela",
];
const DNI_KROTKO = ["", "pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."];
const MIESIACE = [
  "",
  "stycznia",
  "lutego",
  "marca",
  "kwietnia",
  "maja",
  "czerwca",
  "lipca",
  "sierpnia",
  "września",
  "października",
  "listopada",
  "grudnia",
];
// Dzień w dymku odnowienia i terminu kursu
export function popoverDay(date: IsoDate, today: IsoDate): string {
  const [, miesiac, dzien] = date.split("-").map(Number);
  return date === addDays(today, 1)
    ? `jutro, ${DNI_KROTKO[weekdayOf(date)]} ${dzien} ${MIESIACE[miesiac]}`
    : `${DNI[weekdayOf(date)]}, ${dzien} ${MIESIACE[miesiac]}`;
}
// .btn.s z makiety: 30 px, promień 8 px, 13 px
const PRZYCISK = "h-[30px] gap-1.5 rounded-[8px] px-2.5 text-[13px]";

export function RenewalPopover({
  item,
  anchor,
  today,
  currency,
  side = "bottom",
  align = "center",
  onClose,
  onHide,
}: {
  item: RenewalItem;
  // Kliknięty wpis odnowienia; odłączony od DOM (np. po odświeżeniu) zamyka dymek
  anchor: HTMLElement | null;
  today: IsoDate;
  // Symbol waluty z profilu
  currency: string;
  // Tydzień i dzień: pod wpisem, wyśrodkowany; miesiąc: obok wpisu, jak dymek bloku
  side?: "bottom" | "right";
  align?: "start" | "center" | "end";
  onClose: () => void;
  // „Ukryj odnowienia”: wyłącza warstwę (rodzic pokazuje toast z „Cofnij”)
  onHide?: () => void;
}) {
  const kotwica = anchor?.isConnected ? anchor : null;
  const tresc = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!kotwica) onClose();
  });
  if (!kotwica) return null;

  const [, miesiacN, dzienN] = item.next.split("-").map(Number);
  const pola = [
    {
      k: "Kwota",
      v: item.amount !== null ? `${formatMoney(item.amount)} ${currency}` : "—",
      liczba: true,
    },
    {
      k: "Cykl",
      v: item.cycle === "month" ? "co miesiąc" : "co rok",
      liczba: false,
    },
    {
      k: "Następne odnowienie",
      v: `${dzienN} ${MIESIACE[miesiacN]}`,
      liczba: true,
    },
    { k: item.categoryName, v: item.categoryLabel ?? "—", liczba: false },
  ];

  return (
    <Popover open onOpenChange={(otwarty) => !otwarty && onClose()}>
      <PopoverAnchor virtualRef={{ current: kotwica }} />
      <PopoverContent
        ref={tresc}
        role="dialog"
        aria-label={`Odnowienie ${item.title}`}
        side={side}
        align={align}
        sideOffset={side === "bottom" ? 6 : 8}
        collisionPadding={12}
        onInteractOutside={(e) => {
          // Klik w ten sam wpis zamyka dymek (przełącza go rodzic), nie otwiera od nowa
          if (e.target instanceof Node && kotwica.contains(e.target))
            e.preventDefault();
        }}
        // Fokus przeniesiony gdzie indziej (np. dymek bloku oddaje go swojemu blokowi) nie zamyka
        // podglądu; zamyka go klik obok, Esc i „Zamknij”
        onFocusOutside={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          // Fokus wraca na wpis, gdy był w dymku albo nigdzie (Esc, „Zamknij”); klik w inny blok zostawia go tam
          const aktywny = document.activeElement;
          if (
            kotwica.isConnected &&
            (aktywny === null ||
              aktywny === document.body ||
              tresc.current?.contains(aktywny))
          )
            kotwica.focus();
        }}
        // .popv.rnp: 340 px, padding 14 px, promień 8 px, ramka czarna 7%, cień shadow-lg
        className="relative flex max-h-(--radix-popover-content-available-height) w-[340px] flex-col overflow-y-auto rounded-[8px] border-black/[.07] p-3.5 text-sm shadow-[0_10px_15px_-3px_rgba(0,0,0,.1),0_4px_6px_-4px_rgba(0,0,0,.1)]"
      >
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Zamknij"
          onClick={onClose}
          className="absolute top-2.5 right-2.5 size-[26px] rounded-[6px] text-[#52525b] hover:bg-[#f4f4f5]"
        >
          <X className="size-3.5" aria-hidden="true" />
        </Button>
        {/* .pill w kolorze odnowień z kropką */}
        <Badge className="h-6 gap-1.5 bg-[#f4f4f5] px-[9px] text-[#3f3f46]">
          <span
            aria-hidden="true"
            className="size-1.5 rounded-full bg-current"
          />
          Odnowienie
        </Badge>
        <h3 className="mt-1.5 mb-0.5 pr-7 text-base leading-[22px] font-semibold break-words">
          {item.title}
        </h3>
        <span className="text-[13px] leading-[18px] text-[#52525b] tabular-nums">
          {popoverDay(item.date, today)}
        </span>
        {/* .rn-l: siatka 2 kolumn, kreska #f0f0f2 nad nią */}
        <dl className="mt-3 mb-0 grid grid-cols-2 gap-x-3.5 gap-y-2.5 border-t border-[#f0f0f2] pt-3">
          {pola.map((p) => (
            <div key={p.k}>
              <dt className="text-[11px] text-muted-foreground">{p.k}</dt>
              <dd
                className={`m-0 mt-0.5 text-[13px] font-medium break-words ${p.liczba ? "tabular-nums" : ""}`}
              >
                {p.v}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-2.5 mb-0 text-xs text-[#52525b]">
          Odnowienia pochodzą z modułu Pieniądze — w kalendarzu tylko je
          widać.
        </p>
        {/* .pf: kreska #f0f0f2, odstęp 6 px */}
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#f0f0f2] pt-3">
          <Button variant="outline" size="sm" asChild className={PRZYCISK}>
            {/* Strona systemowa przekierowuje do Pieniędzy, zwykła strona z szablonu otwiera się u siebie */}
            <Link href={`/strony/${item.pageId}`}>Otwórz w Subskrypcjach</Link>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onHide}
            className={`${PRZYCISK} hover:bg-[#f4f4f5]`}
          >
            Ukryj odnowienia
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
