"use client";

import { startTransition, useEffect, useLayoutEffect, useOptimistic, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarIcon, Plus } from "lucide-react";
import { toast } from "sonner";

import { KpiRow } from "@/components/kpi-row";
import { PageHeading } from "@/components/page-heading";
import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { SAVE_ERROR, useUndoToast } from "@/features/sport/sport-dialog";
import { deleteTrip, restoreTrip } from "./actions";
import { DeleteTripDialog } from "./delete-trip-dialog";
import { splitTrips, travelKpis } from "./list-model";
import type { TravelData, TripSummary } from "./model";
import { NextTrip } from "./next-trip";
import { TravelMap } from "./travel-map";
import { BudgetPanel, TemplatesPanel } from "./travel-side";
import { TripFormDialog } from "./trip-form-dialog";
import { ENTRANCE } from "./trip-ui";
import { TripsTable, type TripTab } from "./trips-table";
import { useRowFocus } from "./use-row-focus";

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

      <div className="box-border flex w-full flex-col gap-4 px-7 pt-6 pb-10">
        <div className="mb-1">
          <PageHeading label="01 · Podróże · wyjazdy" title="Podróże" after="wyjazdy" spaceBelow>
            <BudgetPanel split={split} currency={data.currency} />
            <TemplatesPanel up={up} />
          </PageHeading>
        </div>

        {trips.length > 0 && (
          <div className={`mb-1 [animation-delay:60ms] ${ENTRANCE}`}>
            <KpiRow label="Podróże w liczbach" items={travelKpis(split, data.currency)} />
          </div>
        )}

        <div className={trips.length > 0 ? "grid grid-cols-[522px_minmax(0,1fr)] gap-4 min-[1600px]:grid-cols-2" : undefined}>
          <TravelMap split={split} today={data.today} selected={selected} onPick={pick} onAdd={() => setCreating(true)} />
          {trips.length > 0 && <NextTrip trip={nearest} data={data} onAdd={() => setCreating(true)} />}
        </div>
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

      {creating && <TripFormDialog data={data} onClose={() => setCreating(false)} />}
      {toDelete && <DeleteTripDialog trip={toDelete} currency={data.currency} onClose={() => setDeletingId(null)} onDelete={(p) => remove(toDelete, p)} />}
    </div>
  );
}
