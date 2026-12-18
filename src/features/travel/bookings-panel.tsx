"use client";

// Panel „Rezerwacje” (CMTrip 04): kody, płatności i menu wiersza. Tu stoją też okna zwrotu i usuwania opłaconej rezerwacji.
import { useLayoutEffect, useState } from "react";
import { Copy, Ellipsis, Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MENU, MENU_ITEM } from "@/features/projects/projects-table";
import { cn } from "@/lib/utils";
import { DeleteBookingDialog } from "./delete-booking-dialog";
import { bookingMoney, bookingName, dm, timeText, tripBudget, tripZl, type BookingKind, type TripBooking } from "./model";
import { RefundDialog } from "./refund-dialog";
import type { TripSideProps } from "./trip-side";
import { SidePanel } from "./trip-ui";

const TYP: Record<BookingKind, [string, string]> = {
  flight: ["LOT", "bg-[#eef2fd] text-[#2643a8]"],
  stay: ["NOC", "bg-[#ecf5ee] text-[#2f5239]"],
  ticket: ["BIL", "bg-[#fff7ed] text-[#c2410c]"],
  other: ["INNE", "bg-[#f4f4f5] text-[#3f3f46]"],
};
const TH = "h-10 border-b border-black/[.07] bg-[#fafafa] px-3 font-mono text-[11px] font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-6";
const TD = "border-t border-black/[.07] px-3 py-2.5 align-middle first:pl-6 group-first:border-t-0";

export function BookingsPanel({ page, save, onBooking, highlight }: Pick<TripSideProps, "page" | "save" | "onBooking"> & { highlight: boolean }) {
  const { trip, bookings, payments } = page.data;
  const zl = (gr: number) => tripZl(gr, page.currency);
  const [zwrotId, setZwrotId] = useState<string | null>(null);
  const [usuwanaId, setUsuwanaId] = useState<string | null>(null);
  // Opuszczony ekran zostaje w <Activity>, więc okna zamykamy sami
  useLayoutEffect(
    () => () => {
      setZwrotId(null);
      setUsuwanaId(null);
    },
    [],
  );
  const zwrot = bookings.find((b) => b.id === zwrotId);
  const usuwana = bookings.find((b) => b.id === usuwanaId);
  const suma = tripBudget(page.data);
  const domyslne = page.accounts.find((a) => a.id === page.defaultAccountId)?.name;
  const zKonta = domyslne ? ` z konta ${domyslne}` : "";

  async function kopiuj(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      toast(`Skopiowano kod ${code}`);
    } catch {
      toast.error("Nie udało się skopiować kodu. Zezwól przeglądarce na schowek i spróbuj ponownie.");
    }
  }
  function usun(b: TripBooking, keep: boolean) {
    const { net } = bookingMoney(b, trip.people, payments);
    const zaplata = net <= 0 ? "" : keep ? ` · ${zl(net)} zostaje w kosztach` : ` razem z zapłatą ${zl(net)}`;
    setUsuwanaId(null);
    void save.deleteBooking(b.id, keep, `Usunięto „${b.title}”${zaplata}`);
  }
  const kiedy = (date: string | null, od: number | null, doo: number | null) =>
    date === null ? "" : `${dm(date)}${od === null ? "" : ` ${timeText(od, page.clock)}${doo === null ? "" : `–${timeText(doo, page.clock)}`}`}`;

  return (
    <SidePanel
      id="tp-book"
      nr="04"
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
          opłacone <b>{zl(suma.paidBookings)}</b>
          {suma.due > 0 && (
            <>
              {" · do opłacenia "}
              <b>{zl(suma.due)}</b>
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
              const opis = [kiedy(b.date, b.startMin, b.endMin), kiedy(b.date2, b.start2, b.end2), b.details].filter(Boolean).join(" · ") || "bez szczegółów";
              const stan =
                m.left > 0
                  ? `${zl(m.left)} ${b.dueDate === null ? "do opłacenia" : `do ${dm(b.dueDate)}`}`
                  : m.last
                    ? `opłacone ${dm(m.last.date)}${m.refunded ? ` · zwrot ${zl(m.refunded)}` : ""}`
                    : "";
              const podCena =
                m.over > 0
                  ? `nadpłata ${zl(m.over)}`
                  : m.paidIn > 0 && m.left > 0
                    ? `wpłacone ${tripZl(m.paidIn, "").trim()}`
                    : b.price === 0
                      ? "bez dopłaty"
                      : b.per === "person"
                        ? `${tripZl(b.price, "").trim()} × ${trip.people} os.`
                        : "za grupę";
              return (
                <tr key={b.id} className="group hover:bg-[#fcfcfb]">
                  <td className={TD}>
                    <span className={cn("grid h-6 w-9 place-items-center rounded-[4px] font-mono text-[11px] font-semibold tracking-[.04em]", TYP[b.kind][1])}>{TYP[b.kind][0]}</span>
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
                            onClick={() => void kopiuj(b.code)}
                            className="relative inline-flex h-5 max-w-full flex-none after:absolute after:-inset-1 cursor-pointer items-center gap-1 rounded-[4px] border border-black/10 bg-[#fafafa] px-1.5 font-mono text-[11px] tracking-[.04em] text-[#18181b] outline-none hover:border-[#3f7350] hover:bg-[#f0f0ee] focus-visible:shadow-focus"
                          >
                            <Copy aria-hidden="true" className="size-[11px] flex-none" />
                            <span className="truncate">{b.code}</span>
                          </button>
                        )}
                        <small title={opis} className="min-w-0 truncate text-xs text-muted-foreground">
                          {opis}
                        </small>
                      </div>
                      {stan && (
                        <span
                          title={stan}
                          className={cn(
                            "max-w-full self-start truncate rounded-[6px] px-[9px] text-xs leading-6 font-medium",
                            m.left > 0 ? "bg-[#fdf4d7] text-[#7a5a06]" : "bg-[#ecf5ee] text-[#2f5239]",
                          )}
                        >
                          {stan}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className={cn(TD, "text-right font-mono text-[12.5px]")}>
                    <div className="flex flex-col items-end gap-0.5">
                      <b className="font-medium whitespace-nowrap">{b.price === 0 ? "w cenie" : zl(m.cost)}</b>
                      <small className={cn("text-[11px]", m.over > 0 ? "text-[#7a5a06]" : "whitespace-nowrap text-muted-foreground")}>{podCena}</small>
                    </div>
                  </td>
                  <td className={cn(TD, "pr-6 pl-0 text-right")}>
                    {/* modal={false}: menu modalne blokowałoby kliknięcia w oknie, które się z niego otwiera */}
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
                            onSelect={() => void save.payBooking(b.id, `Opłacone: ${bookingName(b.title)}, ${zl(m.left)}${trip.inMoney ? ` · w Pieniądzach${zKonta}` : ""}`)}
                          >
                            Oznacz jako opłacone
                            <span className="text-xs leading-4 font-normal text-[#52525b]">{`${zl(m.left)}, dziś${zKonta}`}</span>
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem className={MENU_ITEM} onSelect={() => onBooking(b.id)}>
                          Edytuj
                        </DropdownMenuItem>
                        {m.net > 0 && (
                          <DropdownMenuItem className={MENU_ITEM} onSelect={() => setZwrotId(b.id)}>
                            Zapisz zwrot…
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator className="-mx-1.5 my-1 bg-[#f0f0f2]" />
                        {/* Pytamy też o w pełni zwróconą: bez pytania z Pieniędzy zniknęłyby wpłata i zwrot */}
                        <DropdownMenuItem className={cn(MENU_ITEM, "text-[#b42318] focus:text-[#b42318]")} onSelect={() => (m.last ? setUsuwanaId(b.id) : usun(b, false))}>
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
      {zwrot && <RefundDialog key={zwrot.id} page={page} save={save} booking={zwrot} onClose={() => setZwrotId(null)} />}
      {usuwana && <DeleteBookingDialog page={page} booking={usuwana} onDelete={(keep) => usun(usuwana, keep)} onClose={() => setUsuwanaId(null)} />}
    </SidePanel>
  );
}
