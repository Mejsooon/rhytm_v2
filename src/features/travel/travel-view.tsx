"use client";

import { startTransition, useEffect, useLayoutEffect, useOptimistic, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarIcon, Plus } from "lucide-react";
import { toast } from "sonner";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { EatBar } from "@/features/food/day-charts";
import { MoneyReadouts } from "@/features/money/readouts";
import { SAVE_ERROR, useUndoToast } from "@/features/sport/sport-dialog";
import { deleteTrip, restoreTrip } from "./actions";
import { DeleteTripDialog } from "./delete-trip-dialog";
import { splitTrips, travelLead, travelReadout } from "./list-model";
import type { TravelData, TripSummary } from "./model";
import { NextTrip } from "./next-trip";
import { TravelMap } from "./travel-map";
import { TravelSide } from "./travel-side";
import { TripFormDialog } from "./trip-form-dialog";
import { TripsTable, type TripTab } from "./trips-table";
import { useRowFocus } from "./use-row-focus";

const ENTRANCE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";

export function TravelView({ data: serverData, openNew = false }: { data: TravelData; openNew?: boolean }) {
  const router = useRouter();
  const undoToast = useUndoToast();
  const focusAfterDelete = useRowFocus();
  const [trips, hide] = useOptimistic(serverData.trips, (list, id: string) => list.filter((t) => t.trip.id !== id));
  const data: TravelData = { ...serverData, trips };
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  // null = the default: the nearest trip and the tab that has something in it
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [pickedTab, setPickedTab] = useState<TripTab | null>(null);
  // <Activity> keeps a left screen: dialogs must not wait for the return
  useLayoutEffect(
    () => () => {
      setCreating(false);
      setDeletingId(null);
    },
    [],
  );
  // Entry with `?nowy=1` works once: the address is restored at once, so it does not race with the move to the new trip
  useEffect(() => {
    if (!openNew) return;
    const t = setTimeout(() => {
      setCreating(true);
      router.replace("/podroze", { scroll: false });
    });
    return () => clearTimeout(t);
  }, [openNew, router]);

  const split = splitTrips(data);
  const { nearest, up } = split;
  const selected = (trips.find((t) => t.trip.id === pickedId) ?? nearest)?.trip.id ?? null;
  const tab = pickedTab ?? (up.length ? "up" : "past");
  const toDelete = trips.find((t) => t.trip.id === deletingId);

  function pick(t: TripSummary) {
    setPickedId(t.trip.id);
    if (tab !== "all") setPickedTab(t.state === "past" ? "past" : "up");
  }

  function remove(t: TripSummary, payments: "keep" | "remove" | null) {
    setDeletingId(null);
    setPickedTab(null);
    const menu = document.querySelector(`#tr-list [data-remove="${t.trip.id}"]`);
    if (menu) focusAfterDelete(menu, "#tr-list [data-remove]", "new-trip");
    startTransition(async () => {
      hide(t.trip.id);
      const result = await deleteTrip(t.trip.id, payments).catch(() => null);
      if (!result?.ok) toast.error(result?.message ?? SAVE_ERROR);
      else undoToast(`Wyjazd „${t.trip.title}” w Koszu${payments === "keep" ? " · zapłaty zostają w Pieniądzach" : payments === "remove" ? " · zapłaty usunięte" : ""}`, () => restoreTrip(t.trip.id));
      router.refresh();
    });
  }

  return (
    <div className="flex min-w-0 flex-col">
      <ModuleHeader
        ask
        title="Podróże"
        webAction={
          <>
            {nearest && (
              <Button asChild variant="outline" className="gap-1.5 border-black/10 bg-white text-foreground no-underline hover:bg-[#f6f6f6] has-[>svg]:px-4">
                <Link href={`/kalendarz?widok=tydzien&data=${nearest.trip.start}`}>
                  <CalendarIcon aria-hidden="true" className="size-[15px]" />
                  Pokaż w kalendarzu
                </Link>
              </Button>
            )}
            <Button id="new-trip" className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={() => setCreating(true)}>
              <Plus aria-hidden="true" className="size-[15px]" />
              Nowy wyjazd
            </Button>
          </>
        }
      />

      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        <div className={ENTRANCE}>
          <span className="kk">:: 01 · Podróże · wyjazdy</span>
          <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
            Podróże<span className="text-[#8a8a86]"> / wyjazdy</span>
          </h2>
          <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">{travelLead(split, data.today)}</p>
        </div>

        {trips.length > 0 && (
          <div className={`[animation-delay:60ms] [&_b]:font-sans! ${ENTRANCE}`}>
            <MoneyReadouts
              label="Podróże w liczbach"
              items={travelReadout(split, data).map((r) => ({
                k: r.k,
                v: r.v,
                u: r.u,
                customBar: r.bar && <EatBar eaten={r.bar.done} plan={r.bar.plan} of={r.bar.of} label={`${r.k}: ${r.d}, ${r.sub}`} className="mt-[7px] mb-[3px]" />,
                note: r.d,
                sub: r.sub,
                tip: { rows: r.rows, note: r.note },
              }))}
            />
          </div>
        )}

        <div className={trips.length > 0 ? "grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4" : undefined}>
          <div className="flex min-w-0 flex-col gap-4">
            <TravelMap split={split} today={data.today} selected={selected} onPick={pick} onAdd={() => setCreating(true)} />
            {trips.length > 0 && (
              <TripsTable
                split={split}
                today={data.today}
                currency={data.currency}
                tab={tab}
                onTab={setPickedTab}
                selected={selected}
                onPick={pick}
                onSelect={(t) => setPickedId(t.trip.id)}
                // The question about payments makes sense only when they are in money
                onDelete={(t) => (t.payments.length && t.trip.inMoney ? setDeletingId(t.trip.id) : remove(t, null))}
                onAdd={() => setCreating(true)}
              />
            )}
          </div>
          {trips.length > 0 && (
            <aside aria-label="Najbliższy wyjazd, budżet i szablony" className="flex min-w-0 flex-col gap-4">
              <NextTrip trip={nearest} data={data} onAdd={() => setCreating(true)} />
              <TravelSide split={split} currency={data.currency} onAdd={() => setCreating(true)} />
            </aside>
          )}
        </div>
      </div>

      {creating && <TripFormDialog data={data} onClose={() => setCreating(false)} />}
      {toDelete && <DeleteTripDialog trip={toDelete} currency={data.currency} onClose={() => setDeletingId(null)} onDelete={(p) => remove(toDelete, p)} />}
    </div>
  );
}
