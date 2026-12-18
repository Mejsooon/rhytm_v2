"use client";

import { useLayoutEffect, useState } from "react";
import { Copy, Ellipsis, Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MENU, MENU_ITEM } from "@/features/projects/projects-table";
import { cn } from "@/lib/utils";
import { DeleteBookingDialog } from "./delete-booking-dialog";
import { bookingMoney, bookingName, dm, timeText, tripBudget, tripMoney, type BookingKind, type TripBooking } from "./model";
import { RefundDialog } from "./refund-dialog";
import type { TripSideProps } from "./trip-side";
import { SidePanel } from "./trip-ui";

const KIND_STYLE: Record<BookingKind, [string, string]> = {
  flight: ["LOT", "bg-[#eef2fd] text-[#2643a8]"],
  stay: ["NOC", "bg-[#ecf5ee] text-[#2f5239]"],
  ticket: ["BIL", "bg-[#fff7ed] text-[#c2410c]"],
  other: ["INNE", "bg-[#f4f4f5] text-[#3f3f46]"],
};
const TH = "h-10 border-b border-black/[.07] bg-[#fafafa] px-3 font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6";
const TD = "border-t border-black/[.07] px-3 py-2.5 align-middle first:pl-6 group-first:border-t-0";

export function BookingsPanel({ page, save, onBooking, highlight }: Pick<TripSideProps, "page" | "save" | "onBooking"> & { highlight: boolean }) {
  const { trip, bookings, payments } = page.data;
  const money = (cents: number) => tripMoney(cents, page.currency);
  const [refundId, setRefundId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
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
  const budget = tripBudget(page.data);
  const defaultAccountName = page.accounts.find((a) => a.id === page.defaultAccountId)?.name;
  const fromAccountText = defaultAccountName ? ` z konta ${defaultAccountName}` : "";

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      toast(`Skopiowano kod ${code}`);
    } catch {
      toast.error("Nie udało się skopiować kodu. Zezwól przeglądarce na schowek i spróbuj ponownie.");
    }
  }
  function remove(b: TripBooking, keep: boolean) {
    const { net } = bookingMoney(b, trip.people, payments);
    const paymentNote = net <= 0 ? "" : keep ? ` · ${money(net)} zostaje w kosztach` : ` razem z zapłatą ${money(net)}`;
    setDeletingId(null);
    void save.deleteBooking(b.id, keep, `Usunięto „${b.title}”${paymentNote}`);
  }
  const when = (date: string | null, startMin: number | null, endMin: number | null) =>
    date === null ? "" : `${dm(date)}${startMin === null ? "" : ` ${timeText(startMin, page.clock)}${endMin === null ? "" : `–${timeText(endMin, page.clock)}`}`}`;

  return (
    <SidePanel
      id="tp-book"
      number="04"
      title="Rezerwacje"
      count={bookings.length}
      delay={120}
      highlight={highlight}
      right={
        <Button
          variant="outline"
          size="sm"
          className="h-[30px] gap-1.5 border-black/10 bg-white px-2.5 text-[13px] hover:bg-[#f4f4f5] has-[>svg]:px-2.5"
          onClick={() => onBooking(null)}
        >
          <Plus aria-hidden="true" className="size-[13px]" />
          rezerwacja
        </Button>
      }
      footer={
        <span>
          opłacone <b>{money(budget.paidBookings)}</b>
          {budget.due > 0 && (
            <>
              {" · do opłacenia "}
              <b>{money(budget.due)}</b>
            </>
          )}
        </span>
      }
    >
      {bookings.length === 0 ? (
        <p className="m-0 px-6 py-[18px] text-[13.5px] leading-5 text-muted-foreground">Brak rezerwacji. Lot, nocleg i bilety będą tu razem z kodami i płatnościami.</p>
      ) : (
        <table className="w-full table-fixed border-collapse text-sm">
          <thead>
            <tr>
              <th className={cn(TH, "w-[68px] text-left")}>Typ</th>
              <th className={cn(TH, "text-left")}>Rezerwacja</th>
              <th className={cn(TH, "w-24 text-right")}>Cena</th>
              <th className={cn(TH, "w-12 p-0")}>
                <span className="sr-only">Akcje</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {bookings.map((b) => {
              const m = bookingMoney(b, trip.people, payments);
              const details = [when(b.date, b.startMin, b.endMin), when(b.date2, b.start2, b.end2), b.details].filter(Boolean).join(" · ") || "bez szczegółów";
              const status =
                m.left > 0
                  ? `${money(m.left)} ${b.dueDate === null ? "do opłacenia" : `do ${dm(b.dueDate)}`}`
                  : m.last
                    ? `opłacone ${dm(m.last.date)}${m.refunded ? ` · zwrot ${money(m.refunded)}` : ""}`
                    : "";
              const priceNote =
                m.over > 0
                  ? `nadpłata ${money(m.over)}`
                  : m.paidIn > 0 && m.left > 0
                    ? `wpłacone ${tripMoney(m.paidIn, "").trim()}`
                    : b.price === 0
                      ? "bez dopłaty"
                      : b.per === "person"
                        ? `${tripMoney(b.price, "").trim()} × ${trip.people} os.`
                        : "za grupę";
              return (
                <tr key={b.id} className="group hover:bg-[#fcfcfb]">
                  <td className={TD}>
                    <span className={cn("grid h-6 w-9 place-items-center rounded-[4px] font-mono text-[11px] font-semibold tracking-[.04em]", KIND_STYLE[b.kind][1])}>{KIND_STYLE[b.kind][0]}</span>
                  </td>
                  <td className={TD}>
                    <div className="flex min-w-0 flex-col gap-1">
                      <b className="leading-5 font-medium break-words">{b.title}</b>
                      <div className="flex min-w-0 items-center gap-1.5">
                        {b.code && (
                          <button
                            type="button"
                            aria-label={`Kopiuj kod ${b.code}`}
                            title="Kopiuj kod"
                            onClick={() => void copy(b.code)}
                            className="relative inline-flex h-5 max-w-full flex-none after:absolute after:-inset-1 cursor-pointer items-center gap-1 rounded-[4px] border border-black/10 bg-[#fafafa] px-1.5 font-mono text-[11px] tracking-[.04em] text-[#18181b] outline-none hover:border-[#3f7350] hover:bg-[#f0f0ee] focus-visible:shadow-focus"
                          >
                            <Copy aria-hidden="true" className="size-[11px] flex-none" />
                            <span className="truncate">{b.code}</span>
                          </button>
                        )}
                        <small title={details} className="min-w-0 truncate text-xs text-muted-foreground">
                          {details}
                        </small>
                      </div>
                      {status && (
                        <span
                          title={status}
                          className={cn(
                            "max-w-full self-start truncate rounded-[6px] px-[9px] text-xs leading-6 font-medium",
                            m.left > 0 ? "bg-[#fdf4d7] text-[#7a5a06]" : "bg-[#ecf5ee] text-[#2f5239]",
                          )}
                        >
                          {status}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className={cn(TD, "text-right font-mono text-[12.5px]")}>
                    <div className="flex flex-col items-end gap-0.5">
                      <b className="font-medium whitespace-nowrap">{b.price === 0 ? "w cenie" : money(m.cost)}</b>
                      <small className={cn("text-[11px]", m.over > 0 ? "text-[#7a5a06]" : "whitespace-nowrap text-muted-foreground")}>{priceNote}</small>
                    </div>
                  </td>
                  <td className={cn(TD, "pr-6 pl-0 text-right")}>
                    {/* modal={false}: a modal menu would block clicks in the dialog opened from it */}
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label={`Akcje: ${b.title}`} className="size-[30px] text-[#18181b]">
                          <Ellipsis aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" sideOffset={6} className={cn(MENU, "w-[236px]")}>
                        {m.left > 0 && (
                          <DropdownMenuItem
                            className={cn(MENU_ITEM, "flex-col items-start gap-0")}
                            onSelect={() => void save.payBooking(b.id, `Opłacone: ${bookingName(b.title)}, ${money(m.left)}${trip.inMoney ? ` · w Pieniądzach${fromAccountText}` : ""}`)}
                          >
                            Oznacz jako opłacone
                            <span className="text-xs leading-4 font-normal text-[#52525b]">{`${money(m.left)}, dziś${fromAccountText}`}</span>
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem className={MENU_ITEM} onSelect={() => onBooking(b.id)}>
                          Edytuj
                        </DropdownMenuItem>
                        {m.net > 0 && (
                          <DropdownMenuItem className={MENU_ITEM} onSelect={() => setRefundId(b.id)}>
                            Zapisz zwrot…
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator className="-mx-1.5 my-1 bg-[#f0f0f2]" />
                        {/* We ask about a fully refunded one too: otherwise the payment and the refund would vanish from money without a question */}
                        <DropdownMenuItem className={cn(MENU_ITEM, "text-[#b42318] focus:text-[#b42318]")} onSelect={() => (m.last ? setDeletingId(b.id) : remove(b, false))}>
                          Usuń
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {refunding && <RefundDialog key={refunding.id} page={page} save={save} booking={refunding} onClose={() => setRefundId(null)} />}
      {deleting && <DeleteBookingDialog page={page} booking={deleting} onDelete={(keep) => remove(deleting, keep)} onClose={() => setDeletingId(null)} />}
    </SidePanel>
  );
}
