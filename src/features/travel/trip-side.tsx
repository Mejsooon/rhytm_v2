"use client";

// Prawa kolumna wyjazdu (CMTrip, aside)
import type { TripPage } from "./model";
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

export function TripSide(props: TripSideProps) {
  return <aside aria-label="Szczegóły wyjazdu">{props.page.data.trip.title}</aside>;
}
