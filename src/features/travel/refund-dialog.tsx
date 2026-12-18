"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { parseAmount } from "@/features/money/model";
import { FERR, SportDialog } from "@/features/sport/sport-dialog";
import { bookingMoney, tripMoney, type TripBooking, type TripPage } from "./model";
import { AccountChips, Field } from "./trip-ui";
import type { useTripSave } from "./use-trip-save";

export function RefundDialog({ page, save, booking, onClose }: { page: TripPage; save: ReturnType<typeof useTripSave>; booking: TripBooking; onClose: () => void }) {
  const { trip, payments } = page.data;
  const money = (cents: number) => tripMoney(cents, page.currency);
  // The state as of opening: during the save the refund is already subtracted
  const [m] = useState(() => bookingMoney(booking, trip.people, payments));
  // A retried save after a lost response updates the same refund
  const [id] = useState(() => crypto.randomUUID());
  const [amount, setAmount] = useState(tripMoney(m.over || m.net, "").replace(/\s/g, ""));
  // Money usually goes back where it came from; an archived account takes no refund
  const [account, setAccount] = useState(page.accounts.find((a) => a.id === m.last?.accountId)?.id ?? page.defaultAccountId ?? page.accounts[0]?.id ?? "");
  const [tried, setTried] = useState(false);
  const [pending, setPending] = useState(false);
  const cents = parseAmount(amount) ?? 0;
  const invalid = cents <= 0 || cents > m.net;
  const overpaymentOnly = m.over > 0 && cents <= m.over;

  async function submit() {
    if (pending) return;
    setTried(true);
    if (invalid) return document.getElementById("rf-v")?.focus();
    setPending(true);
    if (await save.refundBooking(booking.id, { id, amount: cents, accountId: account }, `Zwrot ${money(cents)} · ${overpaymentOnly ? "nadpłata niższa" : "koszt wyjazdu niższy"}`)) onClose();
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
        <Button className="px-4" disabled={pending} onClick={() => void submit()}>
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
            value={amount}
            aria-invalid={tried && invalid}
            aria-describedby={tried && invalid ? "rf-e" : undefined}
            onChange={(e) => setAmount(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void submit()}
          />
          {tried && invalid && (
            <span id="rf-e" role="alert" className={FERR}>
              {`Zwrot od 0,01 do ${money(m.net)}.`}
            </span>
          )}
        </div>
        <AccountChips label="Na konto" accounts={page.accounts} value={account} onChange={setAccount} />
        <span className="text-xs leading-4 text-[#52525b]">
          {overpaymentOnly
            ? `Wyrówna nadpłatę ${money(m.over)}, koszt wyjazdu zostaje bez zmian. To nie przychód.`
            : trip.inMoney
              ? "Obniży koszt wyjazdu i sumę kategorii Podróże. To nie przychód."
              : "Obniży koszt wyjazdu. To nie przychód."}
        </span>
      </div>
    </SportDialog>
  );
}
