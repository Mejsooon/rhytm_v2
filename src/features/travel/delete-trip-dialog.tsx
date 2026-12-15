"use client";

// Usunięcie wyjazdu z zapłatami (CMTravelDelete): zostawić je w Pieniądzach czy usunąć razem z wyjazdem
import { plPlural } from "@/features/sport/model";
import { SportDialog } from "@/features/sport/sport-dialog";
import { termText } from "./list-model";
import { tripZl, type TripSummary } from "./model";

const OPCJA =
  "flex w-full flex-none cursor-pointer flex-col rounded-[8px] border border-black/10 bg-white px-3.5 py-3 text-left text-[#18181b] outline-none hover:border-[#c4c4cc] hover:bg-[#fafafa] focus-visible:shadow-focus";
const PODPIS = "text-xs leading-4 text-muted-foreground";

export function DeleteTripDialog({ trip: t, currency, onClose, onDelete }: { trip: TripSummary; currency: string; onClose: () => void; onDelete: (payments: "keep" | "remove") => void }) {
  const zaplacone = tripZl(t.money.paid, currency);
  const rezerwacje = t.bookings.length ? `, ${plPlural(t.bookings.length, "rezerwacja", "rezerwacje", "rezerwacji")} z kodami` : "";
  return (
    <SportDialog title={`Usunąć wyjazd „${t.trip.title}”?`} description={`${termText(t)} · zapłacone ${zaplacone}`} pending={false} onClose={onClose} actions={null}>
      <button type="button" className={OPCJA} onClick={() => onDelete("keep")}>
        <b className="leading-5 font-medium">Usuń wyjazd, zostaw zapłaty</b>
        <span className={PODPIS}>{`Pieniądze nie wróciły. ${plPlural(t.payments.length, "transakcja zostaje", "transakcje zostają", "transakcji zostaje")} w kategorii Podróże.`}</span>
      </button>
      <button type="button" className={OPCJA} onClick={() => onDelete("remove")}>
        <b className="leading-5 font-medium">Usuń wyjazd razem z zapłatami</b>
        <span className={PODPIS}>{`Wpisy były pomyłką albo pieniądze wróciły.${t.money.paid > 0 ? ` Salda kont wzrosną o ${zaplacone}.` : ""}`}</span>
      </button>
      <p className="m-0 mt-1 text-[13px] leading-[19px] text-muted-foreground">
        {`Do Kosza na 30 dni trafią też plan dni${rezerwacje} i lista do spakowania.`}
        {t.state !== "past" && " Bloki wyjazdu znikną z Kalendarza, a pominięte stałe bloki wrócą."}
      </p>
    </SportDialog>
  );
}
