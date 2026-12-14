"use client";

// Prawa kolumna wyjazdu (CMTrip, aside): 04 rezerwacje, 05 budżet, 06 do spakowania, 07 w Kalendarzu
import { useEffect } from "react";

import { BookingsPanel } from "./bookings-panel";
import { BudgetPanel } from "./budget-panel";
import type { TripPage } from "./model";
import { PackingPanel } from "./packing-panel";
import { TripCalendarPanel } from "./trip-calendar-panel";
import type { useTripSave } from "./use-trip-save";

export type TripSideProps = {
  // Wyjazd z nałożonymi zmianami, które jeszcze się zapisują
  page: TripPage;
  save: ReturnType<typeof useTripSave>;
  // null = nowa rezerwacja
  onBooking: (bookingId: string | null) => void;
  onEdit: () => void;
  // Panel do podświetlenia i przewinięcia
  highlight?: "book" | "pack";
};

export function TripSide({ page, save, onBooking, onEdit, highlight }: TripSideProps) {
  useEffect(() => {
    if (highlight) document.getElementById(`tp-${highlight}`)?.scrollIntoView({ block: "center" });
  }, [highlight]);
  return (
    <aside aria-label="Szczegóły wyjazdu" className="flex min-w-0 flex-col gap-4">
      <BookingsPanel page={page} save={save} onBooking={onBooking} highlight={highlight === "book"} />
      <BudgetPanel page={page} save={save} />
      <PackingPanel page={page} save={save} onEdit={onEdit} highlight={highlight === "pack"} />
      <TripCalendarPanel page={page} onEdit={onEdit} />
    </aside>
  );
}
