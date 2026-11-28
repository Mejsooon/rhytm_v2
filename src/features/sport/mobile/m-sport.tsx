"use client";

// Ekran „Sport” na telefonie wg CMSport / CMSportCalendar: nagłówek z kilometrami miesiąca, szablonami i „+”,
// zakładki Przegląd / Kalendarz, filtry rodzaju. Dane i liczenie te same co na webie (overview-model).
// `?wybrany=` z kalendarza głównego: poniżej 800 px aktywność jest przekazywana raz do onSelected.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { List, Plus } from "lucide-react";

import { Button, Segment } from "@/components/controls";
import { MIESIACE, type IsoDate } from "@/components/controls/calendar-math";
import { cn } from "@/lib/utils";
import type { SportMonthData } from "../load-sport";
import type { SportItem } from "../model";
import { BIEG, SILA } from "../month-calendar";
import { stats, type Filtr } from "../overview-model";
import { SportEmpty } from "../sport-empty";
import { MSportCalendar } from "./m-sport-calendar";
import { MSportOverview } from "./m-sport-overview";
import { INNE } from "./m-sport-row";

const FILTRY: { value: Filtr; label: string; kolor: string | null }[] = [
  { value: "all", label: "Wszystko", kolor: null },
  { value: "run", label: "Bieg", kolor: BIEG },
  { value: "gym", label: "Siłownia", kolor: SILA },
  { value: "other", label: "Inne", kolor: INNE },
];

export function MSport({
  data,
  items,
  selectedKey = null,
  onAdd,
  onOpen,
  onDelete,
  onReschedule,
  onSelected,
  onStartEmpty,
  onNewRun,
  onNewActivity,
}: {
  data: SportMonthData;
  // Wszystkie sesje i zaplanowane wystąpienia szablonów
  items: SportItem[];
  // ?wybrany={klucz} z kalendarza głównego
  selectedKey?: string | null;
  // „+”: dzień z kalendarza albo null (dziś)
  onAdd: (date: IsoDate | null) => void;
  // Edycja, uzupełnienie albo rozpoczęcie treningu
  onOpen: (item: SportItem) => void;
  onDelete: (item: SportItem) => void;
  onReschedule: (item: SportItem) => void;
  onSelected: (item: SportItem) => void;
  // Przyciski pustego stanu
  onStartEmpty: () => void;
  onNewRun: () => void;
  onNewActivity: () => void;
}) {
  const { today } = data;
  const [zakladka, setZakladka] = useState<"przeglad" | "kalendarz">("przeglad");
  const [filtr, setFiltr] = useState<Filtr>("all");

  // `?wybrany=` obsłużony raz; ref zeruje się, gdy klucz zniknie z adresu (Next 16 Activity trzyma
  // ekran w pamięci, więc ten sam klucz przy kolejnym wejściu z kalendarza ma zadziałać znowu).
  const obsluzonyKlucz = useRef<string | null>(null);
  useEffect(() => {
    if (selectedKey === null) {
      obsluzonyKlucz.current = null;
      return;
    }
    if (obsluzonyKlucz.current === selectedKey) return;
    const telefon = typeof window.matchMedia === "function" && window.matchMedia("(max-width: 799px)").matches;
    if (!telefon) return;
    const item = items.find((i) => i.key === selectedKey);
    // Klucza spoza danych nie ma czym otworzyć — adres czyści SportView
    if (!item) return;
    obsluzonyKlucz.current = selectedKey;
    onSelected(item);
  }, [selectedKey, items, onSelected]);

  // Nowe konto: nic nie zapisane i żadnego szablonu w planie
  if (items.length === 0 && data.templates.length === 0) {
    return (
      <div className="flex flex-col">
        <header className="m-head">
          <h1 className="m-title">Sport</h1>
        </header>
        <div className="px-4">
          <SportEmpty onGym={onStartEmpty} onRun={onNewRun} onActivity={onNewActivity} />
        </div>
      </div>
    );
  }

  const miesiac = MIESIACE[Number(today.slice(5, 7)) - 1];
  const km = stats(items.filter((i) => i.date.slice(0, 7) === today.slice(0, 7))).km;
  const widoczne = filtr === "all" ? items : items.filter((i) => i.kind === filtr);

  return (
    <div className="flex flex-col">
      <header className="m-head py-1">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-medium text-muted-foreground tabular-nums">
            {zakladka === "kalendarz"
              ? "Kalendarz treningów"
              : `${miesiac.charAt(0).toUpperCase()}${miesiac.slice(1)} · ${km.toLocaleString("pl-PL", { maximumFractionDigits: 1 })} km biegu`}
          </div>
          <h1 className="m-title">Sport</h1>
        </div>
        <Button asChild variant="ghost" icon className="max-[799px]:size-11">
          <Link href="/sport/szablony" aria-label="Szablony treningów">
            <List size={20} aria-hidden="true" />
          </Link>
        </Button>
        <Button variant="primary" icon aria-label="Dodaj aktywność" className="max-[799px]:size-11" onClick={() => onAdd(null)}>
          <Plus size={20} aria-hidden="true" />
        </Button>
      </header>

      <div className="mx-4 mt-3 mb-2.5">
        <Segment
          ariaLabel="Widok"
          value={zakladka}
          onChange={setZakladka}
          options={[
            { value: "przeglad", label: "Przegląd" },
            { value: "kalendarz", label: "Kalendarz" },
          ]}
        />
      </div>
      <div role="group" aria-label="Rodzaj aktywności" className="flex gap-2 overflow-x-auto px-4 pb-3">
        {FILTRY.map((f) => (
          <button
            key={f.value}
            type="button"
            aria-pressed={filtr === f.value}
            onClick={() => setFiltr(f.value)}
            className={cn(
              "inline-flex h-11 flex-none cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium outline-none focus-visible:shadow-focus",
              filtr === f.value ? "border-primary bg-primary text-white" : "border-border bg-white text-foreground",
            )}
          >
            {f.kolor && <span aria-hidden="true" className="size-2 rounded-full" style={{ background: f.kolor }} />}
            {f.label}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-4 px-4 pt-1 pb-6">
        {zakladka === "przeglad" ? (
          <MSportOverview data={data} items={items} filtr={filtr} onOpen={onOpen} onDelete={onDelete} onReschedule={onReschedule} onAdd={onAdd} />
        ) : (
          <MSportCalendar data={data} items={widoczne} onOpen={onOpen} onAdd={onAdd} />
        )}
      </div>
    </div>
  );
}
