"use client";

// „Wyślij opinię” / „Zgłoś błąd” wg S2Help.
import * as React from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";

import { Check, Info } from "lucide-react";

import { Button, Segment } from "@/components/controls";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { sendFeedback, type FeedbackInput } from "./actions";
import { WERSJA } from "./version";

export type FeedbackKind = FeedbackInput["kind"];

// Teksty z makiety bez form rodzajowych
const POLE: Record<FeedbackKind, { etykieta: string; ph: string }> = {
  idea: { etykieta: "Co by Ci pomogło?", ph: "Np. widok tablicy w Projektach…" },
  bug: { etykieta: "Co się stało?", ph: "Co zostało kliknięte, co miało się stać i co się stało?" },
  other: { etykieta: "Wiadomość", ph: "Napisz, o co chodzi…" },
};

const EKRANY: Record<string, string> = {
  dzis: "Dziś",
  kalendarz: "Kalendarz",
  sport: "Sport",
  nawyki: "Nawyki i sen",
  strony: "Strony",
  hasla: "Hasła",
  szukaj: "Szukaj",
  ustawienia: "Ustawienia",
};

export function przegladarka(ua: string): string {
  const nazwa = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\//.test(ua)
      ? "Firefox"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "inna";
  const system = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad/.test(ua)
        ? "iOS"
        : /Mac OS/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "inny system";
  return `${nazwa} · ${system}`;
}

export function FeedbackDialog({
  kind: startowy,
  code,
  email,
  onClose,
}: {
  kind: FeedbackKind;
  // Kod błędu z ekranu 500
  code?: string;
  email?: string;
  onClose: () => void;
}) {
  const sciezka = usePathname() ?? "";
  const [kind, setKind] = React.useState<FeedbackKind>(startowy);
  const [tekst, setTekst] = React.useState("");
  const [kontakt, setKontakt] = React.useState(true);
  const [wysylanie, setWysylanie] = React.useState(false);
  const [wyslane, setWyslane] = React.useState(false);
  const ekran = EKRANY[sciezka.split("/")[1] ?? ""] ?? sciezka;

  async function wyslij() {
    setWysylanie(true);
    const wynik = await sendFeedback({
      kind,
      message: tekst,
      contact: kontakt,
      context:
        kind === "bug"
          ? { screen: ekran, browser: przegladarka(navigator.userAgent), version: WERSJA, ...(code ? { code } : {}) }
          : {},
    }).catch(() => null);
    setWysylanie(false);
    // Przy błędzie treść zostaje w formularzu
    if (wynik?.ok) setWyslane(true);
    else toast.error(wynik?.message ?? "Nie udało się wysłać. Spróbuj ponownie.");
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="gap-0 p-0 sm:max-w-[520px]" aria-describedby={undefined}>
        {wyslane ? (
          <div className="flex flex-col items-center gap-1.5 px-7 pt-9 pb-7 text-center">
            <span className="grid size-12 place-items-center rounded-lg bg-success-soft text-success" aria-hidden="true">
              <Check size={22} strokeWidth={2.5} />
            </span>
            <DialogTitle className="mt-2 font-medium">Dzięki, dostaliśmy to</DialogTitle>
            <p className="m-0 mb-3 text-[13px] leading-[18px] text-muted-foreground">
              Jeśli kontakt był zaznaczony, odpiszemy na {email ?? "adres Twojego konta"}.
            </p>
            <Button variant="primary" onClick={onClose}>
              Gotowe
            </Button>
          </div>
        ) : (
          <>
            <div className="px-5 pt-5 pb-1 pr-14">
              <DialogTitle className="font-medium tracking-[-0.01em]">Wyślij opinię</DialogTitle>
              <p className="m-0 text-[13px] leading-[18px] text-muted-foreground">Czytamy każdą.</p>
            </div>
            <div className="flex flex-col gap-3 px-5 py-3.5">
              <Segment
                ariaLabel="Rodzaj zgłoszenia"
                value={kind}
                onChange={setKind}
                options={[
                  { value: "idea", label: "Pomysł" },
                  { value: "bug", label: "Błąd" },
                  { value: "other", label: "Inne" },
                ]}
              />
              <label className="flex flex-col gap-1.5 text-[13px] font-medium">
                {POLE[kind].etykieta}
                <Textarea
                  value={tekst}
                  maxLength={4000}
                  onChange={(e) => setTekst(e.target.value)}
                  placeholder={POLE[kind].ph}
                  rows={5}
                  className="min-h-[110px] resize-y px-3 py-2.5 text-sm leading-5 font-normal"
                />
              </label>
              {kind === "bug" && (
                <p className="m-0 flex items-start gap-2 rounded-lg bg-black/[.03] px-3 py-2.5 text-xs leading-[17px] text-muted-foreground">
                  <Info size={14} className="mt-px flex-none" aria-hidden="true" />
                  <span>
                    Dołączymy automatycznie: ekran „{ekran}”, przeglądarkę i wersję aplikacji
                    {code ? ` oraz kod ${code}` : ""}.
                  </span>
                </p>
              )}
              <label className="flex cursor-pointer items-center gap-2 text-[13px]">
                <Checkbox checked={kontakt} onCheckedChange={(v) => setKontakt(v === true)} />
                Możecie do mnie napisać w tej sprawie
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-border-soft px-5 py-3.5">
              <Button onClick={onClose}>Anuluj</Button>
              <Button variant="primary" disabled={tekst.trim() === "" || wysylanie} onClick={() => void wyslij()}>
                Wyślij
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
