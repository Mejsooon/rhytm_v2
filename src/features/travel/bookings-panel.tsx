"use client";

import { Copy, Ellipsis, Plus } from "lucide-react";
import { toast } from "sonner";

import { HeadingPanelButton, useHeadingPanelClose } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MENU, MENU_ITEM } from "@/features/projects/projects-table";
import { cn } from "@/lib/utils";
import { bookingMoney, bookingName, dm, timeText, tripBudget, tripMoney, type BookingKind } from "./model";
import type { TripSideProps } from "./trip-side";
import { PANEL_FOOT } from "./trip-ui";

const KIND_STYLE: Record<BookingKind, [string, string]> = {
  flight: ["LOT", "bg-[#eef2fd] text-[#2643a8]"],
  stay: ["NOC", "bg-[#ecf5ee] text-[#2f5239]"],
  ticket: ["BIL", "bg-[#fff7ed] text-[#c2410c]"],
  other: ["INNE", "bg-[#f4f4f5] text-[#3f3f46]"],
};
const TH = "h-10 border-b border-black/[.07] bg-[#fafafa] px-3 font-mono text-xs font-medium tracking-[.07em] whitespace-nowrap text-muted-foreground uppercase first:pl-5";
const TD = "border-t border-black/[.07] px-3 py-2.5 align-middle first:pl-5 group-first:border-t-0";

export function BookingsPanel({ page, save, onBooking, onRefund, onDelete }: Pick<TripSideProps, "page" | "save" | "onBooking"> & { onRefund: (bookingId: string) => void; onDelete: (bookingId: string) => void }) {
  const { trip, bookings, payments } = page.data;
  const money = (cents: number) => tripMoney(cents, page.currency);
  const close = useHeadingPanelClose();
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
  // The block closes first, so after the dialog focus returns to its button in the heading
  function openDialog(open: () => void) {
    close();
    open();
  }
  const when = (date: string | null, startMin: number | null, endMin: number | null) =>
    date === null ? "" : `${dm(date)}${startMin === null ? "" : ` ${timeText(startMin, page.clock)}${endMin === null ? "" : `–${timeText(endMin, page.clock)}`}`}`;

  return (
    <>
      <div className="max-h-[min(600px,70vh)] overflow-y-auto">
        <table className="w-full table-fixed border-collapse text-sm">
          <thead>
            <tr>
              <th className={cn(TH, "w-[68px] text-left")}>Typ</th>
              <th className={cn(TH, "text-left")}>Rezerwacja</th>
              <th className={cn(TH, "w-[120px] text-right")}>Cena</th>
              <th className={cn(TH, "w-14 p-0")}>
                <span className="sr-only">Akcje</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {bookings.map((b) => {
              const m = bookingMoney(b, trip.people, payments);
              const details = [when(b.date, b.startMin, b.endMin), b.kind === "stay" ? when(b.date2, b.end2, null) : when(b.date2, b.start2, b.end2), b.details].filter(Boolean).join(" · ") || "bez szczegółów";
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
                    <span className={cn("grid h-6 w-9 place-items-center rounded-[4px] font-mono text-xs font-semibold tracking-[.02em]", KIND_STYLE[b.kind][1])}>{KIND_STYLE[b.kind][0]}</span>
                  </td>
                  <td className={TD}>
                    <div className="flex min-w-0 flex-col gap-1">
                      <b className="leading-5 font-medium break-words">{b.title}</b>
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        {b.code && (
                          <button
                            type="button"
                            aria-label={`Kopiuj kod ${b.code}`}
                            title="Kopiuj kod"
                            onClick={() => void copy(b.code)}
                            className="relative inline-flex h-5 max-w-full flex-none after:absolute after:-inset-1 cursor-pointer items-center gap-1 rounded-[4px] border border-black/10 bg-[#fafafa] px-1.5 font-mono text-xs tracking-[.04em] text-[#18181b] outline-none hover:border-[#3f7350] hover:bg-[#f0f0ee] focus-visible:shadow-focus"
                          >
                            <Copy aria-hidden="true" className="size-[11px] flex-none" />
                            <span className="truncate">{b.code}</span>
                          </button>
                        )}
                        <small className="min-w-0 text-[13px] leading-5 break-words text-muted-foreground">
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
                  <td className={cn(TD, "text-right font-mono text-[13px]")}>
                    <div className="flex flex-col items-end gap-0.5">
                      <b className="font-medium whitespace-nowrap">{b.price === 0 ? "w cenie" : money(m.cost)}</b>
                      <small className={cn("text-xs", m.over > 0 ? "text-[#7a5a06]" : "whitespace-nowrap text-muted-foreground")}>{priceNote}</small>
                    </div>
                  </td>
                  <td className={cn(TD, "pr-4 pl-0 text-right")}>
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
                        <DropdownMenuItem className={MENU_ITEM} onSelect={() => openDialog(() => onBooking(b.id))}>
                          Edytuj
                        </DropdownMenuItem>
                        {m.net > 0 && (
                          <DropdownMenuItem className={MENU_ITEM} onSelect={() => openDialog(() => onRefund(b.id))}>
                            Zapisz zwrot…
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator className="-mx-1.5 my-1 bg-[#f0f0f2]" />
                        {/* We ask about a fully refunded one too: otherwise the payment and the refund would vanish from money without a question */}
                        <DropdownMenuItem className={cn(MENU_ITEM, "text-[#b42318] focus:text-[#b42318]")} onSelect={() => (m.last ? openDialog(() => onDelete(b.id)) : onDelete(b.id))}>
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
      </div>
      <div className={PANEL_FOOT}>
        <span>
          opłacone <b>{money(budget.paidBookings)}</b>
          {budget.due > 0 && (
            <>
              {" · do opłacenia "}
              <b>{money(budget.due)}</b>
            </>
          )}
        </span>
        <HeadingPanelButton variant="outline" className="h-8 gap-1.5 border-black/10 bg-white px-3 text-[13px] hover:bg-[#f4f4f5] has-[>svg]:px-3" onClick={() => onBooking(null)}>
          <Plus aria-hidden="true" className="size-[13px]" />
          Dodaj rezerwację
        </HeadingPanelButton>
      </div>
    </>
  );
}
