"use client";

// Okno „Usunąć rezerwację?” (CMTrip, RB): co zrobić z zapłatą usuwanej rezerwacji (r. 15)
import { SportDialog } from "@/features/sport/sport-dialog";
import { bookingMoney, tripZl, type TripBooking, type TripPage } from "./model";

export function DeleteBookingDialog({ page, booking, onDelete, onClose }: { page: TripPage; booking: TripBooking; onDelete: (keep: boolean) => void; onClose: () => void }) {
  const { trip, payments } = page.data;
  const { paidIn, refunded, net } = bookingMoney(booking, trip.people, payments);
  const zl = (gr: number) => tripZl(gr, page.currency);
  const wybory = [
    {
      keep: true,
      title: trip.inMoney ? "Zostaw zapłatę w Pieniądzach" : "Zostaw zapłatę w kosztach wyjazdu",
      // Wszystko zwrócone: zostają oba wpisy, żeby historia kont się zgadzała
      hint: net > 0 ? "Pieniądze nie wróciły. Kwota przejdzie do „Innych wydatków” wyjazdu." : "Wpłata i zwrot przejdą do „Innych wydatków” wyjazdu.",
    },
    { keep: false, title: "Usuń też zapłatę", hint: trip.inMoney ? "Wpis był pomyłką. Saldo konta i koszt wyjazdu się poprawią." : "Wpis był pomyłką. Koszt wyjazdu się poprawi." },
  ];
  return (
    <SportDialog
      title="Usunąć rezerwację?"
      description={`${booking.title} · zapłacone ${zl(paidIn)}${refunded ? ` · zwrot ${zl(refunded)}` : ""}`}
      pending={false}
      onClose={onClose}
      actions={null}
      className="w-[min(480px,calc(100vw-32px))]"
    >
      {wybory.map((w) => (
        <button
          key={w.title}
          type="button"
          onClick={() => onDelete(w.keep)}
          className="w-full cursor-pointer rounded-[8px] border border-black/[.07] bg-white px-3.5 py-3 text-left outline-none hover:border-[#c4c4cc] focus-visible:shadow-focus"
        >
          <b className="block leading-5 font-medium">{w.title}</b>
          <span className="mt-px block text-xs leading-4 text-muted-foreground">{w.hint}</span>
        </button>
      ))}
    </SportDialog>
  );
}
