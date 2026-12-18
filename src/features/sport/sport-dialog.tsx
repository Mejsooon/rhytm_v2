"use client";

// Wspólne części okien Sportu (CMSport .dlg): rama, pole daty z kalendarzykiem, skala trudności, wiersz przełącznika
// i toast z „Cofnij”.
import { useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CalendarIcon } from "lucide-react";
import { Dialog as DialogPrimitive, Popover as PopoverPrimitive } from "radix-ui";
import { toast } from "sonner";

import { formatDatePl } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { showLimit } from "@/features/plan/limits";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";
import type { IsoDate } from "./model";
import { dataKrotko } from "./week-model";

export const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
// .lbl, .inp, .ferr, .fld, .seg, .btn z makiety
export const LBL = "block font-mono text-[11px] leading-4 font-normal tracking-[.07em] text-muted-foreground uppercase";
export const POLE =
  "h-9 rounded-[6px] border-black/10 px-2.5 font-mono text-sm tabular-nums aria-[invalid=true]:border-[#d92d20] aria-[invalid=true]:shadow-[0_0_0_3px_rgba(217,45,32,.12)]";
export const FERR = "m-0 text-xs leading-4 text-[#b42318]";
export const FLD = "flex min-w-0 flex-col gap-1.5";
export const SEG = "h-8 px-3 text-sm font-medium text-[#52525b] data-[state=on]:bg-black/[.06] data-[state=on]:text-[#18181b]";
// Okna Nawyków (CMHabits): .lbl i .seg button ciaśniejsze niż w Sporcie, .stp button
export const ETYKIETA = cn(LBL, "leading-[14px]");
export const SEGMENT = cn(SEG, "h-[34px] text-[13.3px]");
export const KROK = "size-8 rounded-[8px] border-[#e4e4e7] p-0 text-base font-normal shadow-none hover:bg-[#f4f4f5]";
export const BTN = "h-9 border-black/10 bg-white px-4 hover:bg-[#f4f4f5] hover:text-foreground";

// „Cofnij” woła serwer i odświeża ekran; bez `cofnij` sam komunikat
// `inny`: dodatkowy przycisk obok „Cofnij”; `id`: kolejne wywołanie podmienia ten sam komunikat
export function useUndoToast() {
  const router = useRouter();
  return (tekst: string, cofnij?: () => Promise<ActionResult>, inny?: { label: string; onClick: () => void }, id?: string) => {
    const przycisk = cofnij && {
      label: "Cofnij",
      onClick: async () => {
        const w = await cofnij().catch(() => null);
        if (!w?.ok) toast.error(w?.message ?? BLAD_ZAPISU);
        router.refresh();
      },
    };
    const opcje = inny ? { action: inny, cancel: przycisk } : przycisk && { action: przycisk };
    toast(tekst, id === undefined ? opcje : { ...opcje, id });
  };
}

// Zapis okna: jeden naraz, po odroczonych usunięciach (`flush`: false = nie udały się i komunikat już był, wynik null).
// Po udanym zapisie okno zostaje zablokowane, bo zaraz się zamknie.
export function useSave(flush?: () => Promise<boolean>) {
  const wToku = useRef(false);
  const [pending, setPending] = useState(false);
  async function zapisz<T extends { ok: boolean }>(akcja: () => Promise<T>) {
    if (wToku.current) return null;
    wToku.current = true;
    setPending(true);
    const w = !flush || (await flush()) ? await akcja().catch(() => ({ ok: false as const, message: BLAD_ZAPISU, field: undefined })) : null;
    if (!w?.ok) {
      // Limit planu Free: wspólne okno nad tym, a powód i tak zostaje przy formularzu
      showLimit(w);
      wToku.current = false;
      setPending(false);
    }
    return w;
  }
  return { pending, save: zapisz };
}

// Otwarte okna od wierzchniego: gdzie wróci fokus, ramka okna i okno pod spodem
type Okno = { powrot: Element | null; ramka: Element; pod: Okno | null };
let wierzch: Okno | null = null;

// Okno bez własnego przycisku otwierającego: po zamknięciu fokus wraca do elementu sprzed otwarcia
export function useReturnFocus() {
  const moje = useRef<Okno | null>(null);
  return {
    onOpenAutoFocus: (e: Event) => {
      // Okno otwarte z menu: pozycja menu zaraz znika, więc fokus wraca do przycisku tego menu
      const menu = document.activeElement?.closest("[role=menu]");
      const powrot = menu ? document.getElementById(menu.getAttribute("aria-labelledby") ?? "") : document.activeElement;
      // Okno w miejsce poprzedniego („Zaplanuj ten bieg”): kliknięty przycisk zniknął razem z nim, więc przejmuje jego powrót
      const zamiast = wierzch && !wierzch.ramka.isConnected ? wierzch : null;
      moje.current = {
        powrot: zamiast && powrot === document.body ? zamiast.powrot : powrot,
        ramka: e.currentTarget as Element,
        pod: zamiast ? zamiast.pod : wierzch,
      };
      wierzch = moje.current;
    },
    onCloseAutoFocus: (e: Event) => {
      e.preventDefault();
      const okno = moje.current;
      // Nowe okno weszło w miejsce tego i już trzyma fokus
      const zastapione = wierzch !== okno && wierzch?.ramka.isConnected;
      while (wierzch && !wierzch.ramka.isConnected) wierzch = wierzch.pod;
      if (!okno || zastapione) return;
      // Przycisk wyłączony na czas zapisu oddaje fokus stronie: wtedy wraca on do okna pod spodem, a nie za nie
      const cel = okno.powrot !== document.body && okno.powrot?.isConnected ? okno.powrot : okno.pod?.ramka;
      if (cel instanceof HTMLElement) cel.focus();
    },
  };
}

export function SportDialog({
  kk,
  title,
  description,
  mono = false,
  wide = false,
  narrow = false,
  alert = false,
  closable = !alert,
  cancelLabel = "Anuluj",
  pending,
  info,
  actions,
  onClose,
  onCancel = onClose,
  onEscapeKeyDown,
  className,
  children,
}: {
  // .sx-kk nad tytułem
  kk?: string;
  title: string;
  description?: string;
  // Opis z datą i godziną cyframi mono
  mono?: boolean;
  wide?: boolean;
  // .dlg.sm2 ze zwykłą treścią
  narrow?: boolean;
  // Krótkie pytanie o potwierdzenie (.dlg.sm2): bez treści, × tylko na życzenie
  alert?: boolean;
  closable?: boolean;
  // null = bez lewego przycisku (okno z samym „Gotowe”)
  cancelLabel?: string | null;
  // Trwa zapis: Esc, ×, klik w tło i „Anuluj” nie zamykają okna, żeby błąd miał gdzie się pokazać
  pending: boolean;
  // Stopka: lewa strona i przyciski po „Anuluj”
  info?: ReactNode;
  actions: ReactNode;
  onClose: () => void;
  // Lewy przycisk stopki, gdy ma tylko wrócić do poprzedniego kroku
  onCancel?: () => void;
  // preventDefault zatrzymuje zamknięcie, np. gdy Escape ma najpierw zamknąć formularz w oknie
  onEscapeKeyDown?: (e: KeyboardEvent) => void;
  // Szerokość spoza stałych rozmiarów
  className?: string;
  children?: ReactNode;
}) {
  const fokus = useReturnFocus();
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent
        {...(alert && { role: "alertdialog" })}
        showCloseButton={closable}
        onEscapeKeyDown={onEscapeKeyDown}
        {...(!description && { "aria-describedby": undefined })}
        {...fokus}
        className={cn(
          "flex max-h-[calc(100vh-48px)] flex-col gap-0 rounded-[10px] border-black/[.07] p-0 text-sm sm:max-w-none",
          alert || narrow ? "w-[min(440px,calc(100vw-32px))]" : wide ? "w-[min(680px,calc(100vw-32px))]" : "w-[min(540px,calc(100vw-32px))]",
          className,
        )}
      >
        <div className="flex-none px-5 pt-5 pb-1">
          {kk && <span className="kk mt-1 block">{kk}</span>}
          <DialogTitle className="m-0 mb-0.5 pr-9 font-[family-name:var(--font-dm-sans)] text-lg leading-6 font-medium tracking-[-.01em]">{title}</DialogTitle>
          {description && (
            <DialogPrimitive.Description className={cn("m-0 text-[13px] leading-5 text-[#52525b]", mono && "font-mono tabular-nums")}>
              {description}
            </DialogPrimitive.Description>
          )}
        </div>
        {children && <div className="flex min-h-0 flex-col gap-2 overflow-y-auto px-5 py-3.5">{children}</div>}
        <div className={cn("flex flex-none flex-wrap items-center justify-end gap-2 border-t border-black/[.07] px-5 py-3.5", alert && "mt-3")}>
          {info}
          {cancelLabel !== null && (
            <Button variant="outline" className={BTN} disabled={pending} onClick={onCancel}>
              {cancelLabel}
            </Button>
          )}
          {actions}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// .sel-t.pk + .mcal: przycisk z datą i kalendarzyk ze skrótami („Dziś”, „Wczoraj” albo „Jutro”)
export function DateField({
  value,
  onChange,
  today,
  weekStart,
  shortcuts,
  min,
  max,
  keep,
  invalid = false,
  describedBy,
  label = "Data",
  full = false,
  text,
  className,
}: {
  // null = jeszcze nie wybrana
  value: IsoDate | null;
  onChange: (d: IsoDate) => void;
  today: IsoDate;
  weekStart: "mon" | "sun";
  // Pusta lista = skróty stoją w oknie obok pola
  shortcuts: { label: string; date: IsoDate }[];
  // Dni poza zakresem są wyłączone
  min?: IsoDate;
  max?: IsoDate;
  // Dzień sprzed `min`, który mimo to można wybrać
  keep?: IsoDate | null;
  invalid?: boolean;
  // id komunikatu o błędzie
  describedBy?: string;
  // Nazwa dla czytnika, gdy w oknie jest kilka dat
  label?: string;
  // dd.mm.rrrr zamiast dnia tygodnia
  full?: boolean;
  // Napis przycisku zamiast daty („Inny dzień”)
  text?: string;
  className?: string;
}) {
  const [otwarty, setOtwarty] = useState(false);
  const data = (d: IsoDate) => new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8)));
  // Rok tylko wtedy, gdy nie jest bieżący
  const napis =
    value === null ? "Wybierz" : full ? formatDatePl(value) : `${dataKrotko(value)}${value.slice(0, 4) === today.slice(0, 4) ? "" : `.${value.slice(0, 4)}`}`;
  function wybierz(d: IsoDate) {
    onChange(d);
    setOtwarty(false);
  }
  return (
    <Popover open={otwarty} onOpenChange={setOtwarty}>
      <PopoverPrimitive.Trigger asChild>
        <Button
          type="button"
          variant="outline"
          aria-label={`${label}: ${napis}`}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          className={cn(
            "aria-[invalid=true]:border-[#d92d20] aria-[invalid=true]:shadow-[0_0_0_3px_rgba(217,45,32,.12)] h-9 justify-start gap-2 rounded-[6px] border-black/10 bg-white px-2.5 hover:border-[#c4c4cc] hover:bg-white aria-expanded:border-[#3f7350] aria-expanded:shadow-[0_0_0_3px_rgba(63,115,80,.15)] has-[>svg]:px-2.5",
            className,
          )}
        >
          <CalendarIcon aria-hidden="true" className={cn("size-[15px]", text === undefined && "text-muted-foreground")} />
          {text ?? <b className="font-mono text-[13px] font-semibold tabular-nums">{napis}</b>}
        </Button>
      </PopoverPrimitive.Trigger>
      <PopoverContent align="start" aria-label="Wybierz datę" className="w-auto rounded-[8px] border-black/[.07] p-2.5">
        <Calendar
          mode="single"
          required
          selected={value === null ? undefined : data(value)}
          defaultMonth={data(value ?? min ?? today)}
          today={data(today)}
          weekStartsOn={weekStart === "sun" ? 0 : 1}
          disabled={[...(min ? (keep && keep < min ? [{ before: data(keep) }, { after: data(keep), before: data(min) }] : [{ before: data(min) }]) : []), ...(max ? [{ after: data(max) }] : [])]}
          onSelect={(d) =>
            d && wybierz(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`)
          }
          className="p-0"
          classNames={{ today: "rounded-md font-semibold text-[#2f5239] shadow-[inset_0_0_0_1px_#3f7350]" }}
        />
        {shortcuts.length > 0 && (
          <div className="mt-2 flex gap-1.5 border-t border-[#f0f0f2] pt-2">
            {shortcuts.map((s) => (
              <Button key={s.label} type="button" variant="outline" size="sm" className="border-black/10 text-[13px]" onClick={() => wybierz(s.date)}>
                {s.label}
              </Button>
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

// .rpe10: 1–4 zielony, 5–7 bursztynowy, 8–10 pomarańczowy; drugi klik zdejmuje wybór
export function RpeScale({
  value,
  onChange,
  required,
  invalid = false,
  describedBy,
}: {
  value: number | null;
  onChange: (n: number | null) => void;
  required?: boolean;
  // Próba zapisu bez oceny: czerwone ramki
  invalid?: boolean;
  describedBy?: string;
}) {
  return (
    <ToggleGroup
      type="single"
      aria-label="Trudność od 1 do 10"
      aria-required={required}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      value={value === null ? "" : String(value)}
      onValueChange={(v) => onChange(v ? Number(v) : null)}
      spacing={1}
      className="grid w-full grid-cols-10"
    >
      {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
        <ToggleGroupItem
          key={n}
          value={String(n)}
          className={cn(
            "h-8 w-full rounded-[8px] border border-black/10 bg-white px-0 text-[13px] font-medium text-[#52525b] hover:bg-[#f4f4f5] hover:text-[#52525b] data-[state=on]:text-white",
            invalid && "border-[#d1453b]",
            n >= 8
              ? "data-[state=on]:border-[#c2410c] data-[state=on]:bg-[#c2410c]"
              : n >= 5
                ? "data-[state=on]:border-[#e2a23b] data-[state=on]:bg-[#e2a23b]"
                : "data-[state=on]:border-[#3f7350] data-[state=on]:bg-[#3f7350]",
          )}
        >
          {n}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

export const trudnoscSlownie = (n: number | null) =>
  n === null ? "wybierz" : n <= 3 ? "lekko" : n <= 6 ? "umiarkowanie" : n <= 8 ? "ciężko" : "maksymalnie";

// .swrow: klik w całą kartę przełącza
export function SwitchRow({
  label,
  hint,
  checked,
  disabled = false,
  end = false,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  // Zablokowany zostaje w kolejności Tab, żeby czytnik ekranu odczytał z `hint`, dlaczego
  disabled?: boolean;
  // Przełącznik po prawej (CMMoneyAccount)
  end?: boolean;
  onChange: (v: boolean) => void;
}) {
  const opis = useId();
  return (
    <label
      className={cn(
        "flex w-full flex-none cursor-pointer items-center gap-2.5 rounded-[12px] border border-[#f0f0f2] bg-white px-3 py-2.5 hover:bg-[#fafafa] has-aria-disabled:cursor-not-allowed",
        end && "flex-row-reverse justify-between",
      )}
    >
      <Switch
        checked={checked}
        aria-disabled={disabled || undefined}
        aria-describedby={hint ? opis : undefined}
        onCheckedChange={disabled ? undefined : onChange}
        aria-label={label}
        className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
      />
      <span>
        <b className="block text-[13px] leading-5 font-medium">{label}</b>
        {hint && <span id={opis} className="block text-xs leading-4 text-muted-foreground">{hint}</span>}
      </span>
    </label>
  );
}
