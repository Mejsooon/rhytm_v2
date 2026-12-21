"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Bed, MapPin, Search } from "lucide-react";

import { cn } from "@/lib/utils";
import { findPlaces } from "./actions";
import { BaseMap, MapMarker } from "./base-map";
import type { MapBounds } from "./map-math";
import { distanceKm, kmText, placeKey, type LatLon, type Trip, type TripData, type TripPoint } from "./model";

export type PickedPlace = Pick<TripPoint, "place" | "address" | "at" | "kind" | "atStay">;

const DEBOUNCE_MS = 350;
const positionOf = (trip: Trip, m: PickedPlace): LatLon | null => (m.atStay ? trip.stayAt : m.at);
export function placeText(trip: Trip, m: PickedPlace): { title: string; sub: string } {
  if (m.atStay) return { title: trip.stay || "Nocleg", sub: [trip.stayAddress, "nocleg"].filter(Boolean).join(" · ") };
  return { title: m.place || "Miejsce na mapie", sub: [m.address, trip.stayAt && m.at && `${kmText(distanceKm(trip.stayAt, m.at))} od noclegu`].filter(Boolean).join(" · ") };
}
const around = ({ lat, lon }: LatLon, margin: number): MapBounds => [
  [lon - margin, lat - margin],
  [lon + margin, lat + margin],
];
const EUROPE: MapBounds = [
  [-10, 36],
  [30, 60],
];

async function search(text: string, near: LatLon | null, exact: boolean): Promise<PickedPlace[]> {
  const found = await findPlaces(text, near, exact).catch(() => []);
  const list = near ? [...found].sort((a, b) => distanceKm(near, a) - distanceKm(near, b)) : found;
  return list.map((m) => ({ place: m.title, address: m.address, at: { lat: m.lat, lon: m.lon }, kind: m.kind, atStay: false }));
}

export function PlacePicker({
  data,
  pointTitle,
  query,
  value,
  onChange,
  onConfirm,
}: {
  data: TripData;
  // The name for a place pointed at on the map
  pointTitle: string;
  query: string;
  value: PickedPlace | null;
  onChange: (m: PickedPlace | null) => void;
  // Enter in the search box with a place chosen
  onConfirm: (m: PickedPlace) => void;
}) {
  const { trip, points } = data;
  const [q, setQ] = useState(query);
  // The answer to the latest query; null = not here yet
  const [results, setResults] = useState<{ q: string; list: PickedPlace[]; exact: boolean } | null>(null);
  // The text of a running exact search (Enter)
  const [exactQuery, setExactQuery] = useState<string | null>(null);
  const [bounds, setBounds] = useState<MapBounds>(() => {
    const at = (value && positionOf(trip, value)) ?? trip.stayAt;
    return at ? around(at, 0) : trip.at ? around(trip.at, 0.03) : EUROPE;
  });

  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    document.querySelector("#pp-list [aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }, []);

  const trimmed = q.trim();
  const searching = trimmed.length >= 2;
  const searchCenter = trip.stayAt ?? trip.at;
  const [lat, lon] = [searchCenter?.lat, searchCenter?.lon];
  useEffect(() => {
    if (trimmed.length < 2) return;
    // An answer to an earlier text is dropped
    let current = true;
    const t = setTimeout(async () => {
      const list = await search(trimmed, lat === undefined || lon === undefined ? null : { lat, lon }, false);
      if (current) setResults({ q: trimmed, list, exact: false });
    }, DEBOUNCE_MS);
    return () => {
      current = false;
      clearTimeout(t);
    };
  }, [trimmed, lat, lon]);

  async function searchExact() {
    if (exactQuery === trimmed) return;
    setExactQuery(trimmed);
    const list = await search(trimmed, searchCenter, true);
    setExactQuery((d) => (d === trimmed ? null : d));
    // Something else was typed and answered in the meantime
    setResults((shown) => (shown?.q === trimmed ? { q: trimmed, list, exact: true } : shown));
  }

  // Without typed text: the stay and places already in the plan
  const used = new Map<string, PickedPlace>();
  if (trip.stayAt) used.set("bed", { place: "", address: "", at: null, kind: "bed", atStay: true });
  for (const p of points) if (p.at && !used.has(placeKey(trip, p))) used.set(placeKey(trip, p), { place: p.place, address: p.address, at: p.at, kind: p.kind, atStay: false });

  // Results of an earlier text vanish at once, so they cannot be confirmed instead of the new place
  const ready = results?.q === trimmed;
  const list = searching ? (ready ? results.list : []) : [...used.values()];
  const searchingExact = searching && exactQuery === trimmed;
  const nothingFound = searching && !searchingExact && ready && !list.length;
  const isChosen = (m: PickedPlace) => !!value && (m.atStay ? value.atStay : !value.atStay && m.at?.lat === value.at?.lat && m.at?.lon === value.at?.lon);
  const selectedIndex = list.findIndex(isChosen);

  function pickAt(i: number) {
    const m = list[i];
    if (!m) return;
    onChange(m);
    const at = positionOf(trip, m);
    if (at) setBounds(around(at, 0));
    document.getElementById(`pp-${i}`)?.scrollIntoView({ block: "nearest" });
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (list.length) pickAt(selectedIndex < 0 ? (e.key === "ArrowDown" ? 0 : list.length - 1) : (selectedIndex + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      // The choice always comes from the current text or the map: typing a new one clears it
      if (value) onConfirm(value);
      else if (nothingFound && !results.exact) void searchExact();
      else pickAt(0);
    }
  }
  const pointAtMap = (at: LatLon) => onChange({ place: pointTitle || "Miejsce na mapie", address: "wskazane na mapie", at, kind: "see", atStay: false });
  const pin = value && positionOf(trip, value);

  return (
    <div className="-mx-5 -my-3.5 mt-0 grid grid-cols-[minmax(0,1fr)_420px] border-t border-black/[.07]">
      <div className="flex h-[400px] min-w-0 flex-col px-3 py-3.5">
        <label className="mx-1 mb-2.5 flex h-[38px] flex-none items-center gap-2 rounded-[6px] border border-black/10 px-2.5 text-muted-foreground focus-within:border-[#3f7350] focus-within:shadow-[0_0_0_3px_rgba(63,115,80,.25)]">
          <Search aria-hidden="true" className="size-[15px] flex-none" />
          <input
            ref={input}
            role="combobox"
            aria-label="Szukaj miejsca"
            aria-expanded={list.length > 0}
            aria-controls="pp-list"
            aria-activedescendant={selectedIndex >= 0 ? `pp-${selectedIndex}` : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            placeholder="Nazwa albo adres"
            maxLength={120}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              if (e.target.value.trim() !== trimmed && value) onChange(null);
            }}
            onKeyDown={onKeyDown}
            className="min-w-0 flex-1 border-0 bg-transparent text-sm text-[#18181b] outline-none placeholder:text-muted-foreground"
          />
        </label>
        <div role="status" className="contents">
          {nothingFound ? (
            <p className="m-0 px-2 py-3 text-[13.5px] leading-5 text-muted-foreground">
              Nic nie znaleźliśmy.{" "}
              {!results.exact && (
                <button type="button" onClick={() => void searchExact()} className="cursor-pointer border-0 bg-transparent p-0 text-[#18181b] underline outline-none focus-visible:shadow-focus">
                  Enter: szukaj dokładniej
                </button>
              )}{" "}
              Zmień nazwę albo kliknij miejsce na mapie.
            </p>
          ) : (
            (searching || list.length > 0) && <span className="kk-12 mx-2 mt-1 mb-1.5">{!searching ? "W tym wyjeździe" : ready && !searchingExact ? "Wyniki" : "Szukam…"}</span>
          )}
        </div>
        <div id="pp-list" role="listbox" aria-label="Miejsca" className="min-h-0 overflow-y-auto">
          {list.map((m, i) => {
            const t = placeText(trip, m);
            const Icon = m.atStay ? Bed : MapPin;
            return (
              <button
                key={`${m.place}:${m.at?.lat}:${m.at?.lon}:${i}`}
                id={`pp-${i}`}
                type="button"
                role="option"
                aria-selected={i === selectedIndex}
                tabIndex={-1}
                onClick={() => pickAt(i)}
                className={cn("flex w-full cursor-pointer items-start gap-2.5 rounded-[6px] border-0 bg-transparent p-2 text-left text-[#18181b] hover:bg-[#f4f4f5]", i === selectedIndex && "bg-black/[.06] hover:bg-black/[.06]")}
              >
                <Icon aria-hidden="true" className={cn("mt-0.5 size-4 flex-none", i === selectedIndex ? "text-[#c2410c]" : "text-muted-foreground")} />
                <span className="flex min-w-0 flex-col">
                  <b className="text-[13.5px] font-medium">{t.title}</b>
                  <small className="text-xs leading-4 text-muted-foreground">{t.sub}</small>
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <BaseMap style="streets" interactive bounds={bounds} onClick={pointAtMap} label="Mapa: kliknij, żeby wskazać miejsce" className="h-[400px] border-l border-black/[.07]">
        {trip.stayAt && (
          <MapMarker at={trip.stayAt}>
            <i title="Nocleg" className="grid size-5 place-items-center rounded-[4px] bg-[#18181b] text-white shadow-[0_0_0_2px_#fff]">
              <Bed aria-hidden="true" className="size-[11px]" strokeWidth={2.2} />
            </i>
          </MapMarker>
        )}
        {list.map(
          (m, i) =>
            m.at &&
            i !== selectedIndex && (
              <MapMarker key={i} at={m.at}>
                <button
                  type="button"
                  tabIndex={-1}
                  title={m.place}
                  aria-label={`Wybierz: ${m.place}`}
                  onClick={() => pickAt(i)}
                  className="relative size-3.5 after:absolute after:-inset-[7px] cursor-pointer rounded-full border-[2.5px] border-white bg-[#71717a] p-0 shadow-[0_1px_3px_rgba(0,0,0,.35)] hover:bg-[#18181b]"
                />
              </MapMarker>
            ),
        )}
        {pin && (
          <MapMarker at={pin} anchor="bottom" draggable={!value.atStay} onDragEnd={pointAtMap}>
            <svg width="30" height="38" viewBox="0 0 30 38" role="img" aria-label="Wybrane miejsce" className="relative z-10 drop-shadow-[0_2px_3px_rgba(0,0,0,.3)]">
              {!value.atStay && <title>Przeciągnij, żeby poprawić</title>}
              <path d="M15 37C15 37 28 23.5 28 14.5A13 13 0 0 0 2 14.5C2 23.5 15 37 15 37Z" fill="#c2410c" stroke="#fff" strokeWidth="2" />
              <circle cx="15" cy="14.5" r="4.5" fill="#fff" />
            </svg>
          </MapMarker>
        )}
      </BaseMap>
    </div>
  );
}
