"use client";

// Ekran „Podróże / wyjazdy” (CMTravel): odczyt, mapa, oś roku z tabelą i prawa kolumna; puste konto ma samą mapę
import { startTransition, useEffect, useLayoutEffect, useOptimistic, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarIcon, Plus } from "lucide-react";
import { toast } from "sonner";

import { ModuleHeader } from "@/components/shell/module-header";
import { Button } from "@/components/ui/button";
import { EatBar } from "@/features/food/day-charts";
import { MoneyReadouts } from "@/features/money/readouts";
import { BLAD_ZAPISU, useUndoToast } from "@/features/sport/sport-dialog";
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

const WEJSCIE = "animate-[rh-rise_.6s_cubic-bezier(.16,1,.3,1)_both]";

export function TravelView({ data: zSerwera, openNew = false }: { data: TravelData; openNew?: boolean }) {
  const router = useRouter();
  const undoToast = useUndoToast();
  const fokusPoUsunieciu = useRowFocus();
  // Usunięty wyjazd znika od razu
  const [trips, schowaj] = useOptimistic(zSerwera.trips, (lista, id: string) => lista.filter((t) => t.trip.id !== id));
  const data: TravelData = { ...zSerwera, trips };
  const [nowy, setNowy] = useState(false);
  const [usuwany, setUsuwany] = useState<string | null>(null);
  // null = domyślnie: najbliższy wyjazd i zakładka, w której coś jest
  const [wybrany, setWybrany] = useState<string | null>(null);
  const [zakladka, setZakladka] = useState<TripTab | null>(null);
  // <Activity> trzyma opuszczony ekran: okna nie mogą czekać na powrót
  useLayoutEffect(
    () => () => {
      setNowy(false);
      setUsuwany(null);
    },
    [],
  );
  // Wejście z ?nowy=1 działa raz: adres wraca od razu, żeby nie ścigał się z przejściem na nowy wyjazd
  useEffect(() => {
    if (!openNew) return;
    const t = setTimeout(() => {
      setNowy(true);
      router.replace("/podroze", { scroll: false });
    });
    return () => clearTimeout(t);
  }, [openNew, router]);

  const split = splitTrips(data);
  const { nearest, up } = split;
  const selected = (trips.find((t) => t.trip.id === wybrany) ?? nearest)?.trip.id ?? null;
  const tab = zakladka ?? (up.length ? "up" : "past");
  const doUsuniecia = trips.find((t) => t.trip.id === usuwany);

  function wybierz(t: TripSummary) {
    setWybrany(t.trip.id);
    if (tab !== "all") setZakladka(t.state === "past" ? "past" : "up");
  }

  function usun(t: TripSummary, payments: "keep" | "remove" | null) {
    setUsuwany(null);
    setZakladka(null);
    const menu = document.querySelector(`#tr-lista [data-usun="${t.trip.id}"]`);
    if (menu) fokusPoUsunieciu(menu, "#tr-lista [data-usun]", "nowy-wyjazd");
    startTransition(async () => {
      schowaj(t.trip.id);
      const w = await deleteTrip(t.trip.id, payments).catch(() => null);
      if (!w?.ok) toast.error(w?.message ?? BLAD_ZAPISU);
      else undoToast(`Wyjazd „${t.trip.title}” w Koszu${payments === "keep" ? " · zapłaty zostają w Pieniądzach" : payments === "remove" ? " · zapłaty usunięte" : ""}`, () => restoreTrip(t.trip.id));
      router.refresh();
    });
  }

  return (
    <div className="flex min-w-0 flex-col">
      <ModuleHeader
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
            <Button id="nowy-wyjazd" className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={() => setNowy(true)}>
              <Plus aria-hidden="true" className="size-[15px]" />
              Nowy wyjazd
            </Button>
          </>
        }
      />

      <div className="box-border flex w-full flex-col gap-5 px-7 pt-6 pb-10">
        <div className={WEJSCIE}>
          <span className="kk">:: 01 · Podróże · wyjazdy</span>
          <h2 className="m-0 mt-1.5 font-[family-name:var(--font-dm-sans)] text-[44px] leading-[46px] font-medium tracking-[-.04em]">
            Podróże<span className="text-[#8a8a86]"> / wyjazdy</span>
          </h2>
          <p className="m-0 mt-1.5 text-sm leading-5 text-[#52525b]">{travelLead(split, data.today)}</p>
        </div>

        {trips.length > 0 && (
          <div className={`[animation-delay:60ms] [&_b]:font-sans! ${WEJSCIE}`}>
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
            <TravelMap split={split} today={data.today} selected={selected} onPick={wybierz} onAdd={() => setNowy(true)} />
            {trips.length > 0 && (
              <TripsTable
                split={split}
                today={data.today}
                currency={data.currency}
                tab={tab}
                onTab={setZakladka}
                selected={selected}
                onPick={wybierz}
                onSelect={(t) => setWybrany(t.trip.id)}
                // Pytanie o zapłaty ma sens tylko wtedy, gdy są w Pieniądzach
                onDelete={(t) => (t.payments.length && t.trip.inMoney ? setUsuwany(t.trip.id) : usun(t, null))}
                onAdd={() => setNowy(true)}
              />
            )}
          </div>
          {trips.length > 0 && (
            <aside aria-label="Najbliższy wyjazd, budżet i szablony" className="flex min-w-0 flex-col gap-4">
              <NextTrip trip={nearest} data={data} onAdd={() => setNowy(true)} />
              <TravelSide split={split} currency={data.currency} onAdd={() => setNowy(true)} />
            </aside>
          )}
        </div>
      </div>

      {nowy && <TripFormDialog data={data} onClose={() => setNowy(false)} />}
      {doUsuniecia && <DeleteTripDialog trip={doUsuniecia} currency={data.currency} onClose={() => setUsuwany(null)} onDelete={(p) => usun(doUsuniecia, p)} />}
    </div>
  );
}
