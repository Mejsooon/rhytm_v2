"use client";

import { useLayoutEffect, useState } from "react";
import Link from "next/link";

import { HEADING_PANEL_LINK, HeadingPanel } from "@/components/page-heading";
import { plPlural } from "@/features/sport/model";
import { BookingsPanel } from "./bookings-panel";
import { BudgetPanel, EMPTY_EXPENSE } from "./budget-panel";
import { DeleteBookingDialog } from "./delete-booking-dialog";
import { bookingMoney, tripBudget, tripMoney, type TripBooking, type TripPage } from "./model";
import { PackingPanel, type NewItem } from "./packing-panel";
import { RefundDialog } from "./refund-dialog";
import type { useTripSave } from "./use-trip-save";

export type TripPanel = "book" | "budget" | "pack";
export type TripSideProps = {
  // The trip with changes that are still being saved
  page: TripPage;
  save: ReturnType<typeof useTripSave>;
  // null = a new booking
  onBooking: (bookingId: string | null) => void;
  onEdit: () => void;
  // The open block: links from Today and from the list of trips open one too
  panel: TripPanel | null;
  onPanel: (panel: TripPanel | null) => void;
};

// The buttons beside the title with the blocks under them
export function TripSide({ page, save, onBooking, onEdit, panel, onPanel }: TripSideProps) {
  const { trip, bookings, payments, items } = page.data;
  const money = (cents: number) => tripMoney(cents, page.currency);
  const budget = tripBudget(page.data);
  const packed = items.filter((i) => i.done).length;
  // The dialogs live here, because the block with the menu closes under them
  const [refundId, setRefundId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [expense, setExpense] = useState(EMPTY_EXPENSE);
  const [newItem, setNewItem] = useState<NewItem>({ title: "", group: "Ubrania" });
  // A left screen stays in <Activity>, so we close the dialogs ourselves
  useLayoutEffect(
    () => () => {
      setRefundId(null);
      setDeletingId(null);
    },
    [],
  );
  const refunding = bookings.find((b) => b.id === refundId);
  const deleting = bookings.find((b) => b.id === deletingId);
  const panelProps = (id: TripPanel) => ({ open: panel === id, onOpenChange: (open: boolean) => onPanel(open ? id : null) });

  function remove(b: TripBooking, keep: boolean) {
    const { net } = bookingMoney(b, trip.people, payments);
    const paymentNote = net <= 0 ? "" : keep ? ` · ${money(net)} zostaje w kosztach` : ` razem z zapłatą ${money(net)}`;
    setDeletingId(null);
    void save.deleteBooking(b.id, keep, `Usunięto „${b.title}”${paymentNote}`);
  }

  return (
    <>
      <HeadingPanel
        {...panelProps("book")}
        label="Rezerwacje"
        count={bookings.length}
        emptyReason={bookings.length ? undefined : "Pojawią się po dodaniu lotu, noclegu albo biletu"}
        title={<b>Rezerwacje</b>}
        ask={{ detail: `${plPlural(bookings.length, "rezerwacja", "rezerwacje", "rezerwacji")} za ${money(budget.bookings)}, do opłacenia ${money(budget.due)}` }}
        className="w-[560px]"
      >
        <BookingsPanel
          page={page}
          save={save}
          onBooking={onBooking}
          onRefund={setRefundId}
          onDelete={(id) => {
            const b = bookings.find((x) => x.id === id)!;
            if (bookingMoney(b, trip.people, payments).last) setDeletingId(id);
            else remove(b, false);
          }}
        />
      </HeadingPanel>
      <HeadingPanel
        {...panelProps("budget")}
        label="Budżet"
        title={
          <>
            <b>Budżet</b>
            {` · ${tripMoney(budget.total, "").trim()} / ${money(trip.budget)}`}
          </>
        }
        side={
          <Link href="/pieniadze" className={HEADING_PANEL_LINK}>
            Pieniądze →
          </Link>
        }
        ask={{ detail: `${money(budget.total)} z ${money(trip.budget)}` }}
        className="w-[400px]"
      >
        <BudgetPanel page={page} save={save} fields={expense} setFields={setExpense} />
      </HeadingPanel>
      <HeadingPanel
        {...panelProps("pack")}
        label="Do spakowania"
        count={items.length ? `${packed}/${items.length}` : undefined}
        title={<b>Do spakowania</b>}
        side={
          <button
            type="button"
            className="cursor-pointer rounded-sm border-0 bg-transparent p-0 text-[13px] font-medium text-[#3f7350] outline-none hover:underline focus-visible:shadow-focus disabled:pointer-events-none disabled:opacity-50"
            disabled={packed === 0}
            onClick={() => void save.uncheckItems("Odznaczono listę pakowania")}
          >
            Odznacz wszystko
          </button>
        }
        ask={{ detail: `spakowane ${packed} z ${items.length}` }}
        className="w-[400px]"
      >
        <PackingPanel page={page} save={save} onEdit={onEdit} newItem={newItem} setNewItem={setNewItem} />
      </HeadingPanel>
      {refunding && <RefundDialog key={refunding.id} page={page} save={save} booking={refunding} onClose={() => setRefundId(null)} />}
      {deleting && <DeleteBookingDialog page={page} booking={deleting} onDelete={(keep) => remove(deleting, keep)} onClose={() => setDeletingId(null)} />}
    </>
  );
}
