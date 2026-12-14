"use client";

// Okno „Edytuj wyjazd” (CMTripEdit)
import type { TripPage } from "./model";
import type { useTripSave } from "./use-trip-save";

export type EditTripDialogProps = { page: TripPage; save: ReturnType<typeof useTripSave>; onClose: () => void };

export function EditTripDialog(props: EditTripDialogProps) {
  return props.page.data ? <></> : null;
}
