"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";

import { Check, Info } from "lucide-react";

import { Button, Segment } from "@/components/controls";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { sendFeedback } from "./actions";
import type { FeedbackInput } from "./feedback-schema";
import { VERSION } from "./version";

export type FeedbackKind = FeedbackInput["kind"];

const FIELDS: Record<FeedbackKind, { label: string; ph: string }> = {
  idea: { label: "Co by Ci pomogło?", ph: "Np. widok tablicy w Projektach…" },
  bug: { label: "Co się stało?", ph: "Co zostało kliknięte, co miało się stać i co się stało?" },
  other: { label: "Wiadomość", ph: "Napisz, o co chodzi…" },
};

const SCREENS: Record<string, string> = {
  dzis: "Dziś",
  kalendarz: "Kalendarz",
  sport: "Sport",
  nawyki: "Nawyki i sen",
  strony: "Strony",
  hasla: "Hasła",
  szukaj: "Szukaj",
  ustawienia: "Ustawienia",
};

export function browserName(ua: string): string {
  const name = /Edg\//.test(ua)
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
  return `${name} · ${system}`;
}

export function FeedbackDialog({
  kind: initialKind,
  code,
  email,
  onClose,
}: {
  kind: FeedbackKind;
  // Error code from the 500 page
  code?: string;
  email?: string;
  onClose: () => void;
}) {
  const pathname = usePathname() ?? "";
  const [kind, setKind] = React.useState<FeedbackKind>(initialKind);
  const [text, setText] = React.useState("");
  const [contact, setContact] = React.useState(true);
  const [sending, setSending] = React.useState(false);
  const [sent, setSent] = React.useState(false);
  const screen = SCREENS[pathname.split("/")[1] ?? ""] ?? pathname;

  async function send() {
    setSending(true);
    const result = await sendFeedback({
      kind,
      message: text,
      contact,
      context:
        kind === "bug"
          ? { screen, browser: browserName(navigator.userAgent), version: VERSION, ...(code ? { code } : {}) }
          : {},
    }).catch(() => null);
    setSending(false);
    if (result?.ok) setSent(true);
    else toast.error(result?.message ?? "Nie udało się wysłać. Spróbuj ponownie.");
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="gap-0 p-0 sm:max-w-[520px]" aria-describedby={undefined}>
        {sent ? (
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
              <p className="m-0 text-[13px] leading-[18px] text-muted-foreground">Czytamy każdą. Odpowiadamy z kontakt@humaday.com.</p>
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
                {FIELDS[kind].label}
                <Textarea
                  value={text}
                  maxLength={4000}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={FIELDS[kind].ph}
                  rows={5}
                  className="min-h-[110px] resize-y px-3 py-2.5 text-sm leading-5 font-normal"
                />
              </label>
              {kind === "bug" && (
                <p className="m-0 flex items-start gap-2 rounded-lg bg-black/[.03] px-3 py-2.5 text-xs leading-[17px] text-muted-foreground">
                  <Info size={14} className="mt-px flex-none" aria-hidden="true" />
                  <span>
                    Dołączymy automatycznie: ekran „{screen}”, przeglądarkę i wersję aplikacji
                    {code ? ` oraz kod ${code}` : ""}.
                  </span>
                </p>
              )}
              <label className="flex cursor-pointer items-center gap-2 text-[13px]">
                <Checkbox checked={contact} onCheckedChange={(v) => setContact(v === true)} />
                Możecie do mnie napisać w tej sprawie
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-border-soft px-5 py-3.5">
              <Button onClick={onClose}>Anuluj</Button>
              <Button variant="primary" disabled={text.trim() === "" || sending} onClick={() => void send()}>
                Wyślij
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
