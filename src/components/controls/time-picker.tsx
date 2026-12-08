"use client";

import * as React from "react";
import { ClockIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { formatClockTime } from "@/lib/time/timezones";
import { Button } from "./button";
import { ActionPopover } from "./action-popover";

const GODZINY = Array.from({ length: 24 }, (_, i) =>
  String(i).padStart(2, "0"),
);
// Tryb 12 h: siatka 1–12 (bez zera przed jedynką, jak na zegarze)
const GODZINY_12 = Array.from({ length: 12 }, (_, i) => String(i + 1));

const KOMORKA =
  "h-[30px] cursor-pointer rounded-md border border-transparent bg-transparent p-0 font-mono text-xs text-foreground hover:bg-muted aria-pressed:bg-primary aria-pressed:text-primary-foreground";

// Wybór godziny wg .tmb / .tpop / .tgrid / .tcell z SettingsNotifications.dc.html.
// Wyzwalacz jak .igroup z CBlockDialog.dc.html: ikona zegara po lewej i godzina sans.
// Klik godziny zostawia dymek otwarty, klik minut go zamyka.
// Tryb 12 h (spec 9.2): siatka 1–12 i przełącznik AM/PM; wartość zawsze zostaje 'HH:MM' (24 h).
export function TimePicker({
  value,
  onChange,
  ariaLabel,
  clock = "24",
  allowEndOfDay = false,
  disabled = false,
  className,
  hours = [0, 23],
  minuteStep = 5,
  footer,
}: {
  value: string; // 'HH:MM'
  onChange: (v: string) => void;
  ariaLabel: string;
  clock?: "24" | "12";
  // Koniec doby: dodatkowa opcja „24:00” (tylko dla pola „do” bloku kończącego się o północy)
  allowEndOfDay?: boolean;
  // Wyłączony wybór (np. przypomnienie wyłączone): przycisk nie otwiera dymka
  disabled?: boolean;
  // Dodatkowe klasy wyzwalacza (np. w-full w oknie bloku)
  className?: string;
  // Zakres godzin siatki 24 h, obustronnie domknięty (np. [6, 23] w „Własnym terminie”).
  // shortcut: tryb 12 h pokazuje pełną siatkę 1–12, zawęzić, gdy zakres będzie potrzebny w 12 h
  hours?: [number, number];
  // Krok minut (5 albo 15)
  minuteStep?: number;
  // Stopka dymku zamiast „Gotowe” (np. „Wolne w kalendarzu”); `close` zamyka dymek
  footer?: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const [godzina, minuta] = value.split(":");
  const godzinaLiczba = Number(godzina);
  const pm = godzinaLiczba >= 12;
  const wTrybie12 = clock === "12";
  const koniecDoby = allowEndOfDay && value === "24:00";
  const godziny = GODZINY.slice(hours[0], hours[1] + 1);
  const minuty = Array.from({ length: Math.ceil(60 / minuteStep) }, (_, i) =>
    String(i * minuteStep).padStart(2, "0"),
  );

  // 1–12 + AM/PM -> godzina 24 h ('12 AM' = 00, '12 PM' = 12)
  function zGodziny12(g12: number, popoludnie: boolean): string {
    return String((g12 % 12) + (popoludnie ? 12 : 0)).padStart(2, "0");
  }

  return (
    <ActionPopover
      open={open}
      onOpenChange={setOpen}
      width={268}
      align="end"
      trigger={
        <button
          type="button"
          aria-label={ariaLabel}
          aria-haspopup="dialog"
          disabled={disabled}
          className={cn(
            // .igroup: ramka input, promień 10 px, cień xs, ikona muted, tekst sans z cyframi tabelarycznymi
            "inline-flex h-8 min-w-0 cursor-pointer items-center gap-2 rounded-md border border-field-border bg-white bg-clip-padding px-[11px] text-left text-sm text-foreground tabular-nums shadow-xs outline-none transition-[box-shadow,border-color] duration-150 focus-visible:shadow-focus aria-expanded:border-ring aria-expanded:shadow-halo disabled:cursor-not-allowed disabled:opacity-[.64] disabled:shadow-none max-[799px]:h-11",
            className,
          )}
        >
          <ClockIcon
            aria-hidden="true"
            className="size-4 flex-none text-muted-foreground"
          />
          <span className="min-w-0 truncate">
            {wTrybie12
              ? formatClockTime(godzinaLiczba, Number(minuta), "12")
              : value}
          </span>
        </button>
      }
    >
      <div className="flex flex-col gap-2">
        <div className="font-mono text-[11px] uppercase tracking-[.06em] text-muted-foreground">
          Godzina
        </div>
        {wTrybie12 ? (
          <>
            <div className="grid grid-cols-6 gap-[3px]">
              {GODZINY_12.map((g) => (
                <button
                  key={g}
                  type="button"
                  aria-pressed={Number(g) === (godzinaLiczba % 12 || 12)}
                  onClick={() =>
                    onChange(`${zGodziny12(Number(g), pm)}:${minuta}`)
                  }
                  className={KOMORKA}
                >
                  {g}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-[3px]">
              {[false, true].map((popoludnie) => (
                <button
                  key={popoludnie ? "PM" : "AM"}
                  type="button"
                  aria-pressed={pm === popoludnie}
                  // Zmiana AM/PM przesuwa godzinę o 12 h, minuty zostają
                  onClick={() =>
                    onChange(
                      `${zGodziny12(godzinaLiczba % 12 || 12, popoludnie)}:${minuta}`,
                    )
                  }
                  className={KOMORKA}
                >
                  {popoludnie ? "PM" : "AM"}
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="grid grid-cols-6 gap-[3px]">
            {godziny.map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={g === godzina}
                onClick={() => onChange(`${g}:${minuta}`)}
                className={KOMORKA}
              >
                {g}
              </button>
            ))}
          </div>
        )}
        {allowEndOfDay && (
          <button
            type="button"
            aria-pressed={koniecDoby}
            onClick={() => {
              onChange("24:00");
              setOpen(false);
            }}
            className={KOMORKA}
          >
            {formatClockTime(24, 0, clock)}
          </button>
        )}
        <div className="mt-0.5 font-mono text-[11px] uppercase tracking-[.06em] text-muted-foreground">
          Minuty
        </div>
        <div className="grid grid-cols-6 gap-[3px]">
          {minuty.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={!koniecDoby && m === minuta}
              disabled={koniecDoby}
              onClick={() => {
                onChange(`${godzina}:${m}`);
                setOpen(false);
              }}
              className={KOMORKA}
            >
              :{m}
            </button>
          ))}
        </div>
        {footer ? (
          <div className="border-t border-border pt-2">{footer(() => setOpen(false))}</div>
        ) : (
          <div className="flex justify-end border-t border-border pt-2">
            <Button size="sm" onClick={() => setOpen(false)}>
              Gotowe
            </Button>
          </div>
        )}
      </div>
    </ActionPopover>
  );
}
