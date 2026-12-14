"use client";

// Okno „Zapisz zwrot” (CMTrip, RF): od 0,01 do sumy wpłat bez wcześniejszych zwrotów (r. 14)
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { parseAmount } from "@/features/money/model";
import { FERR, SportDialog } from "@/features/sport/sport-dialog";
import { bookingMoney, tripZl, type TripBooking, type TripPage } from "./model";
import { AccountChips, Field } from "./trip-ui";
import type { useTripSave } from "./use-trip-save";

export function RefundDialog({ page, save, booking, onClose }: { page: TripPage; save: ReturnType<typeof useTripSave>; booking: TripBooking; onClose: () => void }) {
  const { trip, payments } = page.data;
  const zl = (gr: number) => tripZl(gr, page.currency);
  // Stan z chwili otwarcia: w trakcie zapisu zwrot jest już odjęty
  const [m] = useState(() => bookingMoney(booking, trip.people, payments));
  // Ponowiony zapis po zerwanej odpowiedzi poprawia ten sam zwrot
  const [id] = useState(() => crypto.randomUUID());
  const [kwota, setKwota] = useState(tripZl(m.over || m.net, "").replace(/\s/g, ""));
  // Pieniądze zwykle wracają tam, skąd wyszły; konto z archiwum nie przyjmie zwrotu
  const [konto, setKonto] = useState(page.accounts.find((a) => a.id === m.last?.accountId)?.id ?? page.defaultAccountId ?? page.accounts[0]?.id ?? "");
  const [proba, setProba] = useState(false);
  const [pending, setPending] = useState(false);
  const gr = parseAmount(kwota) ?? 0;
  const zla = gr <= 0 || gr > m.net;
  const samaNadplata = m.over > 0 && gr <= m.over;

  async function zapisz() {
    if (pending) return;
    setProba(true);
    if (zla) return document.getElementById("rf-v")?.focus();
    setPending(true);
    if (await save.refundBooking(booking.id, { id, amount: gr, accountId: konto }, `Zwrot ${zl(gr)} · ${samaNadplata ? "nadpłata niższa" : "koszt wyjazdu niższy"}`)) onClose();
    else setPending(false);
  }

  return (
    <SportDialog
      title="Zapisz zwrot"
      description={booking.title}
      narrow
      pending={pending}
      onClose={onClose}
      actions={
        <Button className="px-4" disabled={pending} onClick={() => void zapisz()}>
          Zapisz zwrot
        </Button>
      }
    >
      <div className="flex flex-none flex-col gap-3.5">
        <div className="flex flex-col gap-1.5">
          <Field
            id="rf-v"
            label="Kwota zwrotu"
            unit={page.currency}
            inputMode="decimal"
            value={kwota}
            aria-invalid={proba && zla}
            aria-describedby={proba && zla ? "rf-e" : undefined}
            onChange={(e) => setKwota(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void zapisz()}
          />
          {proba && zla && (
            <span id="rf-e" role="alert" className={FERR}>
              {`Zwrot od 0,01 do ${zl(m.net)}.`}
            </span>
          )}
        </div>
        <AccountChips label="Na konto" accounts={page.accounts} value={konto} onChange={setKonto} />
        <span className="text-xs leading-4 text-[#52525b]">
          {samaNadplata
            ? `Wyrówna nadpłatę ${zl(m.over)}, koszt wyjazdu zostaje bez zmian. To nie przychód.`
            : trip.inMoney
              ? "Obniży koszt wyjazdu i sumę kategorii Podróże. To nie przychód."
              : "Obniży koszt wyjazdu. To nie przychód."}
        </span>
      </div>
    </SportDialog>
  );
}
