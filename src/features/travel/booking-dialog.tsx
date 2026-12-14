"use client";

// Okno rezerwacji (CMTripBooking, CMTripDeposit)
import type { TripPage } from "./model";
import type { useTripSave } from "./use-trip-save";

export type BookingDialogProps = { page: TripPage; save: ReturnType<typeof useTripSave>; bookingId: string | null; preset?: "flight"; onClose: () => void };

export function BookingDialog(props: BookingDialogProps) {
  return props.bookingId === undefined ? null : <></>;
}
