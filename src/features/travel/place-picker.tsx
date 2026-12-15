"use client";

// Wybór miejsca punktu planu (CMTripPlace): wyszukiwarka albo klik w mapę ulic. Stopka z wyborem jest w PointDialog.
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Bed, MapPin, Search } from "lucide-react";

import { cn } from "@/lib/utils";
import { findPlaces } from "./actions";
import { BaseMap, MapMarker } from "./base-map";
import type { MapBounds } from "./map-math";
import { distanceKm, kmText, placeKey, type LatLon, type Trip, type TripData, type TripPoint } from "./model";

export type PickedPlace = Pick<TripPoint, "place" | "address" | "at" | "kind" | "atStay">;

const CZEKAJ_MS = 350;
const polozenie = (trip: Trip, m: PickedPlace): LatLon | null => (m.atStay ? trip.stayAt : m.at);
// Nazwa i druga linijka: adres i odległość od noclegu
export function placeText(trip: Trip, m: PickedPlace): { title: string; sub: string } {
  if (m.atStay) return { title: trip.stay || "Nocleg", sub: [trip.stayAddress, "nocleg"].filter(Boolean).join(" · ") };
  return { title: m.place || "Miejsce na mapie", sub: [m.address, trip.stayAt && m.at && `${kmText(distanceKm(trip.stayAt, m.at))} od noclegu`].filter(Boolean).join(" · ") };
}
const okolica = ({ lat, lon }: LatLon, o: number): MapBounds => [
  [lon - o, lat - o],
  [lon + o, lat + o],
];
const EUROPA: MapBounds = [
  [-10, 36],
  [30, 60],
];

async function szukaj(fraza: string, near: LatLon | null, exact: boolean): Promise<PickedPlace[]> {
  const znalezione = await findPlaces(fraza, near, exact).catch(() => []);
  const lista = near ? [...znalezione].sort((a, b) => distanceKm(near, a) - distanceKm(near, b)) : znalezione;
  return lista.map((m) => ({ place: m.title, address: m.address, at: { lat: m.lat, lon: m.lon }, kind: m.kind, atStay: false }));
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
  // Nazwa dla miejsca wskazanego na mapie
  pointTitle: string;
  query: string;
  value: PickedPlace | null;
  onChange: (m: PickedPlace | null) => void;
  // Enter w wyszukiwarce przy wybranym miejscu
  onConfirm: (m: PickedPlace) => void;
}) {
  const { trip, points } = data;
  const [q, setQ] = useState(query);
  // Odpowiedź na ostatnie zapytanie; null = jeszcze nie przyszła
  const [wyniki, setWyniki] = useState<{ q: string; list: PickedPlace[]; exact: boolean } | null>(null);
  // Tekst, dla którego trwa dokładniejsze szukanie (Enter)
  const [dokladnie, setDokladnie] = useState<string | null>(null);
  const [kadr, setKadr] = useState<MapBounds>(() => {
    const at = (value && polozenie(trip, value)) ?? trip.stayAt;
    return at ? okolica(at, 0) : trip.at ? okolica(trip.at, 0.03) : EUROPA;
  });

  const pole = useRef<HTMLInputElement>(null);
  useEffect(() => {
    pole.current?.focus();
    document.querySelector("#pp-lista [aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }, []);

  const fraza = q.trim();
  const szuka = fraza.length >= 2;
  const blisko = trip.stayAt ?? trip.at;
  const [lat, lon] = [blisko?.lat, blisko?.lon];
  useEffect(() => {
    if (fraza.length < 2) return;
    // Odpowiedź na wcześniejszy tekst przepada
    let aktualne = true;
    const t = setTimeout(async () => {
      const list = await szukaj(fraza, lat === undefined || lon === undefined ? null : { lat, lon }, false);
      if (aktualne) setWyniki({ q: fraza, list, exact: false });
    }, CZEKAJ_MS);
    return () => {
      aktualne = false;
      clearTimeout(t);
    };
  }, [fraza, lat, lon]);

  async function szukajDokladniej() {
    if (dokladnie === fraza) return;
    setDokladnie(fraza);
    const list = await szukaj(fraza, blisko, true);
    setDokladnie((d) => (d === fraza ? null : d));
    // Wpisano już coś innego i przyszła na to odpowiedź
    setWyniki((w) => (w?.q === fraza ? { q: fraza, list, exact: true } : w));
  }

  // Bez wpisanego tekstu: nocleg i miejsca, które już są w planie
  const uzyte = new Map<string, PickedPlace>();
  if (trip.stayAt) uzyte.set("bed", { place: "", address: "", at: null, kind: "bed", atStay: true });
  for (const p of points) if (p.at && !uzyte.has(placeKey(trip, p))) uzyte.set(placeKey(trip, p), { place: p.place, address: p.address, at: p.at, kind: p.kind, atStay: false });

  // Wyniki wcześniejszego tekstu znikają od razu, żeby nie dało się ich zatwierdzić zamiast nowego miejsca
  const gotowe = wyniki?.q === fraza;
  const lista = szuka ? (gotowe ? wyniki.list : []) : [...uzyte.values()];
  const trwa = szuka && dokladnie === fraza;
  const nic = szuka && !trwa && gotowe && !lista.length;
  const toSamo = (m: PickedPlace) => !!value && (m.atStay ? value.atStay : !value.atStay && m.at?.lat === value.at?.lat && m.at?.lon === value.at?.lon);
  const wybrany = lista.findIndex(toSamo);

  function wybierz(i: number) {
    const m = lista[i];
    if (!m) return;
    onChange(m);
    const at = polozenie(trip, m);
    if (at) setKadr(okolica(at, 0));
    document.getElementById(`pp-${i}`)?.scrollIntoView({ block: "nearest" });
  }
  function klawisz(e: KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (lista.length) wybierz(wybrany < 0 ? (e.key === "ArrowDown" ? 0 : lista.length - 1) : (wybrany + (e.key === "ArrowDown" ? 1 : -1) + lista.length) % lista.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      // Wybór jest zawsze z bieżącego tekstu albo z mapy: wpisanie nowego go czyści
      if (value) onConfirm(value);
      else if (nic && !wyniki.exact) void szukajDokladniej();
      else wybierz(0);
    }
  }
  const wskaz = (at: LatLon) => onChange({ place: pointTitle || "Miejsce na mapie", address: "wskazane na mapie", at, kind: "see", atStay: false });
  const pinezka = value && polozenie(trip, value);

  return (
    <div className="-mx-5 -my-3.5 mt-0 grid grid-cols-[minmax(0,1fr)_420px] border-t border-black/[.07]">
      <div className="flex h-[400px] min-w-0 flex-col px-3 py-3.5">
        <label className="mx-1 mb-2.5 flex h-[38px] flex-none items-center gap-2 rounded-[6px] border border-black/10 px-2.5 text-muted-foreground focus-within:border-[#3f7350] focus-within:shadow-[0_0_0_3px_rgba(63,115,80,.25)]">
          <Search aria-hidden="true" className="size-[15px] flex-none" />
          <input
            ref={pole}
            role="combobox"
            aria-label="Szukaj miejsca"
            aria-expanded={lista.length > 0}
            aria-controls="pp-lista"
            aria-activedescendant={wybrany >= 0 ? `pp-${wybrany}` : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            placeholder="Nazwa albo adres"
            maxLength={120}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              if (e.target.value.trim() !== fraza && value) onChange(null);
            }}
            onKeyDown={klawisz}
            className="min-w-0 flex-1 border-0 bg-transparent text-sm text-[#18181b] outline-none placeholder:text-muted-foreground"
          />
        </label>
        <div role="status" className="contents">
          {nic ? (
            <p className="m-0 px-2 py-3 text-[13.5px] leading-5 text-muted-foreground">
              Nic nie znaleźliśmy.{" "}
              {!wyniki.exact && (
                <button type="button" onClick={() => void szukajDokladniej()} className="cursor-pointer border-0 bg-transparent p-0 text-[#18181b] underline outline-none focus-visible:shadow-focus">
                  Enter: szukaj dokładniej
                </button>
              )}{" "}
              Zmień nazwę albo kliknij miejsce na mapie.
            </p>
          ) : (
            (szuka || lista.length > 0) && <span className="kk mx-2 mt-1 mb-1.5">{!szuka ? "W tym wyjeździe" : gotowe && !trwa ? "Wyniki" : "Szukam…"}</span>
          )}
        </div>
        <div id="pp-lista" role="listbox" aria-label="Miejsca" className="min-h-0 overflow-y-auto">
          {lista.map((m, i) => {
            const t = placeText(trip, m);
            const Ikona = m.atStay ? Bed : MapPin;
            return (
              <button
                key={`${m.place}:${m.at?.lat}:${m.at?.lon}:${i}`}
                id={`pp-${i}`}
                type="button"
                role="option"
                aria-selected={i === wybrany}
                tabIndex={-1}
                onClick={() => wybierz(i)}
                className={cn("flex w-full cursor-pointer items-start gap-2.5 rounded-[6px] border-0 bg-transparent p-2 text-left text-[#18181b] hover:bg-[#f4f4f5]", i === wybrany && "bg-black/[.06] hover:bg-black/[.06]")}
              >
                <Ikona aria-hidden="true" className={cn("mt-0.5 size-4 flex-none", i === wybrany ? "text-[#c2410c]" : "text-muted-foreground")} />
                <span className="flex min-w-0 flex-col">
                  <b className="text-[13.5px] font-medium">{t.title}</b>
                  <small className="text-xs leading-4 text-muted-foreground">{t.sub}</small>
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <BaseMap style="streets" interactive bounds={kadr} onClick={wskaz} label="Mapa: kliknij, żeby wskazać miejsce" className="h-[400px] border-l border-black/[.07]">
        {trip.stayAt && (
          <MapMarker at={trip.stayAt}>
            <i title="Nocleg" className="grid size-5 place-items-center rounded-[4px] bg-[#18181b] text-white shadow-[0_0_0_2px_#fff]">
              <Bed aria-hidden="true" className="size-[11px]" strokeWidth={2.2} />
            </i>
          </MapMarker>
        )}
        {lista.map(
          (m, i) =>
            m.at &&
            i !== wybrany && (
              <MapMarker key={i} at={m.at}>
                <button
                  type="button"
                  tabIndex={-1}
                  title={m.place}
                  aria-label={`Wybierz: ${m.place}`}
                  onClick={() => wybierz(i)}
                  className="relative size-3.5 after:absolute after:-inset-[7px] cursor-pointer rounded-full border-[2.5px] border-white bg-[#71717a] p-0 shadow-[0_1px_3px_rgba(0,0,0,.35)] hover:bg-[#18181b]"
                />
              </MapMarker>
            ),
        )}
        {pinezka && (
          <MapMarker at={pinezka} anchor="bottom" draggable={!value.atStay} onDragEnd={wskaz}>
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
