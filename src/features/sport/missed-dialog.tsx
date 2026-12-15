"use client";

// Okno niezrobionego treningu (CMSport, .opts i .nz-l): zostaw z powodem albo przenieś na inny dzień; `onlyMove` = samo
// przeniesienie. Komponent tylko pokazuje i woła callbacki; rodzic zapisuje i po udanym zapisie zamyka okno.
import { useRef, useState } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/features/calendar/view-range";
import { CHIP, KROPKA, RGI } from "@/features/today/move-dialog";
import { cn } from "@/lib/utils";
import { SKIP_REASONS, type IsoDate, type SkipReason, type SportItem, type SportStatus } from "./model";
import { dataKrotko } from "./week-model";

// Stan po dacie: „wt. 17.11 · trwa” (to okno i dymek kafelka tygodnia)
export const STAN: Record<SportStatus, string> = {
  planned: "w planie",
  live: "trwa",
  toConfirm: "do potwierdzenia",
  done: "zrobiony",
  missed: "niezrobiony",
};

const OPCJA = "gap-3 px-3.5 py-3 has-data-[state=checked]:bg-[#fafafa]";
const OPCJA_B = "block text-sm font-medium";
const OPCJA_S = "mt-px block text-xs leading-4 text-muted-foreground";

export function MissedDialog({
  item,
  status,
  days,
  today,
  onlyMove,
  onConfirm,
  onClose,
  onCloseAutoFocus,
}: {
  item: SportItem;
  status: SportStatus;
  days: { date: IsoDate; free: boolean }[];
  today: IsoDate;
  onlyMove: boolean;
  onConfirm: (r: { kind: "leave"; reason: SkipReason | null } | { kind: "move"; date: IsoDate }) => Promise<void>;
  onClose: () => void;
  // Fokus po zamknięciu oddaje rodzic (okno nie ma własnego przycisku otwierającego)
  onCloseAutoFocus: (e: Event) => void;
}) {
  const [opcja, setOpcja] = useState<"leave" | "move">("move");
  const [powod, setPowod] = useState<SkipReason | null>(null);
  const [dzien, setDzien] = useState<IsoDate>((days.find((d) => d.free) ?? days[0]).date);
  // Ref blokuje drugi klik w tej samej klatce, stan rysuje `disabled`
  const wToku = useRef(false);
  const [zapisuje, setZapisuje] = useState(false);

  async function zapisz() {
    if (wToku.current) return;
    wToku.current = true;
    setZapisuje(true);
    await onConfirm(opcja === "leave" ? { kind: "leave", reason: powod } : { kind: "move", date: dzien });
    wToku.current = false;
    setZapisuje(false);
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        onCloseAutoFocus={onCloseAutoFocus}
        className="flex max-h-[calc(100vh-48px)] w-[540px] flex-col gap-0 overflow-auto rounded-[10px] p-0 sm:max-w-[540px]"
      >
        <div className="pt-5 pr-14 pl-5">
          <DialogTitle className="text-lg leading-6 font-medium tracking-[-.01em]">
            {onlyMove ? `Przenieś „${item.title}”` : `${item.title} — niezrobiony?`}
          </DialogTitle>
          <DialogPrimitive.Description className="m-0 mt-0.5 font-mono text-[13px] leading-5 text-muted-foreground tabular-nums">
            {`${dataKrotko(item.date)} · ${STAN[status]}`}
          </DialogPrimitive.Description>
        </div>

        <div className="flex flex-col gap-2 px-5 py-4">
          {!onlyMove && (
            <RadioGroup
              aria-label="Co zrobić z treningiem"
              value={opcja}
              onValueChange={(v) => setOpcja(v as "leave" | "move")}
              className="gap-2"
            >
              <label className={cn(RGI, OPCJA)}>
                <RadioGroupItem value="leave" className="mt-0.5" />
                <span>
                  <b className={OPCJA_B}>Zostaw jako niezrobiony</b>{" "}
                  <small className={OPCJA_S}>Zostanie w historii i w statystykach jako niezrobiony.</small>
                </span>
              </label>
              <label className={cn(RGI, OPCJA)}>
                <RadioGroupItem value="move" className="mt-0.5" />
                <span>
                  <b className={OPCJA_B}>Przenieś na inny dzień</b>{" "}
                  <small className={OPCJA_S}>Trening wróci do planu w wybranym dniu.</small>
                </span>
              </label>
            </RadioGroup>
          )}

          {opcja === "leave" ? (
            <>
              <span className="kk mt-2">Powód (opcjonalnie)</span>
              <ToggleGroup
                type="single"
                aria-label="Powód"
                value={powod ?? ""}
                // Drugi klik w wybrany powód odznacza go ("" = bez powodu)
                onValueChange={(v) => setPowod((v || null) as SkipReason | null)}
                spacing={1.5}
                className="flex-wrap"
              >
                {(Object.keys(SKIP_REASONS) as SkipReason[]).map((r) => (
                  <ToggleGroupItem key={r} value={r} className={CHIP}>
                    {SKIP_REASONS[r]}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </>
          ) : (
            <>
              <span className="kk mt-2">Dzień · kropka = bez innego treningu</span>
              <ToggleGroup
                type="single"
                aria-label="Dzień"
                value={dzien}
                // Pojedynczy ToggleGroup pozwala odznaczyć wybór (""), a dzień musi zostać
                onValueChange={(v) => v && setDzien(v)}
                spacing={1.5}
                className="flex-wrap"
              >
                {days.map((d) => (
                  <ToggleGroupItem key={d.date} value={d.date} className={cn(CHIP, d.free && KROPKA)}>
                    {`${d.date === addDays(today, 1) ? "jutro, " : ""}${dataKrotko(d.date)}`}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <span className="text-xs leading-4 text-muted-foreground">
                {days.find((d) => d.date === dzien)?.free ? "Ten dzień jest wolny od treningów." : "Tego dnia masz już inny trening."}
              </span>
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-black/[.07] px-5 py-3.5">
          <Button variant="outline" className="border-black/10" onClick={onClose}>
            Anuluj
          </Button>
          <Button disabled={zapisuje} onClick={() => void zapisz()}>
            {opcja === "leave" ? "Zostaw jako niezrobiony" : `Przenieś na ${dataKrotko(dzien)}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
