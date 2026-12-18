"use client";

import type { CSSProperties } from "react";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { HEADER, PANEL } from "@/features/projects/portfolio-side";
import { plPlural } from "@/features/sport/model";
import { cn } from "@/lib/utils";
import { BaseMap, MapMarker, useMapSize, useMapView, type MapBounds, type MapLine } from "./base-map";
import { amountText, type SplitTrips } from "./list-model";
import { boundsOf, flightArc, project } from "./map-math";
import { HOME, whenText, type City, type LatLon, type TripSummary } from "./model";
import { TILE } from "./trips-table";

// The frame from the mockup: from Portugal to Greece and Scotland
const EUROPE: MapBounds = [[-13, 34], [24.4, 58]];
// Spare degrees around a place outside that frame, so that its label fits
const MARGIN = 4;

const km = (n: number) => `${amountText(Math.round(n) * 100)} km`;
const whenShort = (t: TripSummary) => (t.state === "soon" ? `${t.daysTo} d` : t.state === "now" ? "trwa" : t.trip.start.slice(0, 4));

function boundsFor(places: LatLon[]): MapBounds {
  const [[west, south], [east, north]] = EUROPE;
  const outside = places.filter((p) => p.lon < west || p.lat < south || p.lon > east || p.lat > north);
  return boundsOf([{ lon: west, lat: south }, { lon: east, lat: north }, ...outside.flatMap((p) => [{ lon: p.lon - MARGIN, lat: p.lat - MARGIN }, { lon: p.lon + MARGIN, lat: p.lat + MARGIN }])]) ?? EUROPE;
}

export function TravelMap({ split, today, selected, onPick, onAdd }: { split: SplitTrips; today: string; selected: string | null; onPick: (t: TripSummary) => void; onAdd: () => void }) {
  const { all, year } = split;
  const onMap = all.flatMap((t) => (t.trip.at ? [{ t, at: t.trip.at }] : []));
  const starts = all.length ? [...new Map(all.map((t) => [t.home.code, t.home])).values()] : [HOME];
  const bounds = boundsFor([...starts, ...onMap.map((m) => m.at)]);
  const lines = onMap.map(
    ({ t, at }): MapLine => ({
      id: t.trip.id,
      coords: t.mode === "lot" ? flightArc(t.home, at) : [[t.home.lon, t.home.lat], [at.lon, at.lat]],
      color: t.trip.color,
      dashed: t.mode === "lot",
      dim: t.state === "past" || (selected !== null && selected !== t.trip.id),
    }),
  );
  const farthest = onMap.map((m) => m.t).sort((a, b) => (b.km ?? 0) - (a.km ?? 0))[0];
  const countries = [...new Set(all.map((t) => t.trip.country).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pl"));
  const travelled = split.inYear(year).reduce((a, t) => a + 2 * (t.km ?? 0), 0);

  return (
    <section aria-labelledby="mp-t" className={cn(PANEL, "min-w-0 [animation-delay:90ms]")}>
      <div className={HEADER}>
        <span id="mp-t" className="kk whitespace-nowrap">
          {":: 02 · "}
          <b>Mapa wyjazdów</b>
          {starts.every((s) => s.code === HOME.code) && " · z Warszawy"}
        </span>
        {all.length > 0 && <span className="kk whitespace-nowrap">{plPlural(onMap.length, "znacznik", "znaczniki", "znaczników")}</span>}
      </div>
      <div className="flex min-w-0">
        {/* On a wide screen the map grows and the list next to it stays narrow */}
        <BaseMap
          style="outline"
          look="overview"
          bounds={bounds}
          padding={0}
          interactive
          pageScroll
          lines={lines}
          label="Mapa wyjazdów: klik w znacznik wybiera wyjazd w tabeli"
          className={cn("h-[480px] w-[520px] flex-none rounded-bl-[11px] border-r border-black/[.07]", all.length ? "min-[1600px]:w-auto min-[1600px]:flex-1" : "min-[1600px]:w-1/2")}
        >
          <Markers items={onMap} starts={starts} today={today} selected={selected} onPick={onPick} />
        </BaseMap>

        {all.length > 0 ? (
          <div className="flex h-[480px] min-w-0 flex-1 flex-col min-[1600px]:w-[360px] min-[1600px]:flex-none">
            <div className="min-h-0 overflow-y-auto">
              {all.map((t) => (
                <button
                  key={t.trip.id}
                  type="button"
                  aria-pressed={selected === t.trip.id}
                  aria-label={`Wybierz wyjazd: ${t.trip.title}`}
                  onClick={() => onPick(t)}
                  style={{ "--tc": t.trip.color } as CSSProperties}
                  className="grid h-[60px] w-full cursor-pointer grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-2.5 border-0 border-b border-black/[.07] bg-white pr-4 pl-5 text-left text-[#18181b] outline-none hover:bg-[#fafaf8] focus-visible:shadow-focus-inset aria-pressed:bg-[#f4f4f3] aria-pressed:shadow-[inset_3px_0_0_var(--tc)]"
                >
                  <span className={cn(TILE, t.state === "past" && "opacity-85")}>{t.code}</span>
                  <span className="flex min-w-0 flex-col">
                    <b className="truncate leading-5 font-medium">{t.trip.title}</b>
                    <small className="truncate font-mono text-[11px] leading-5 text-muted-foreground">{t.km === null ? "bez miejsca" : `${t.mode === "lot" ? "lot" : "pociąg"} · ${km(t.km)}`}</small>
                  </span>
                  <span className="font-mono text-[11.5px] whitespace-nowrap text-[#52525b]">{t.state === "soon" ? `za ${whenShort(t)}` : t.state === "now" ? "trwa" : "minione"}</span>
                </button>
              ))}
            </div>
            <div className="mt-auto flex flex-none flex-col gap-2 px-5 pt-3.5 pb-4">
              <dl className="m-0 flex flex-col gap-2 text-[13px]">
                {[
                  ["Najdalej", farthest ? `${farthest.trip.title} · ${km(farthest.km ?? 0)}` : "—"],
                  ["Kraje", countries.length ? `${countries.length} · ${countries.join(", ")}` : "—"],
                  [`W drodze ${year}`, `≈ ${km(travelled)}`],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-2 leading-5 whitespace-nowrap">
                    <dt className="kk">{k}</dt>
                    <dd title={v} className="m-0 truncate font-medium tabular-nums">
                      {v}
                    </dd>
                  </div>
                ))}
              </dl>
              <div aria-hidden="true" className="flex flex-wrap gap-x-3 gap-y-1.5 border-t border-dashed border-black/[.07] pt-2.5 font-mono text-[11px] leading-5 text-muted-foreground *:inline-flex *:items-center *:gap-1.5 [&_i]:border-[#52525b]">
                <span>
                  <i className="size-[9px] rounded-[2px] bg-[#52525b]" />
                  wyjazd
                </span>
                <span>
                  <i className="size-[9px] rounded-[2px] bg-[#52525b] opacity-40" />
                  miniony
                </span>
                <span>
                  <i className="w-[18px] border-t-[1.75px] border-dashed" />
                  lot
                </span>
                <span>
                  <i className="w-[18px] border-t-[1.75px]" />
                  pociąg / auto
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex min-w-0 flex-1 flex-col items-start justify-center px-14">
            <h3 className="m-0 font-[family-name:var(--font-dm-sans)] text-[28px] leading-[34px] font-medium tracking-[-.03em]">Dokąd jedziesz?</h3>
            <p className="m-0 mt-2 mb-5 max-w-[380px] text-[14.5px] leading-[22px] text-[#52525b]">Loty, noclegi, plan dni, budżet i lista do spakowania będą w jednym miejscu.</p>
            <Button className="gap-1.5 shadow-none has-[>svg]:px-4" onClick={onAdd}>
              <Plus aria-hidden="true" className="size-[15px]" />
              Zaplanuj pierwszy wyjazd
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}

// Room for the start city label (three letters) and the longest trip label
const START_LABEL_WIDTH = 36;
const MAX_LABEL_WIDTH = 200;

// The label is on the right, and on the left at the right edge of the map or next to a start city
function Markers({
  items,
  starts,
  today,
  selected,
  onPick,
}: {
  items: { t: TripSummary; at: LatLon }[];
  starts: City[];
  today: string;
  selected: string | null;
  onPick: (t: TripSummary) => void;
}) {
  const size = useMapSize();
  const view = useMapView();
  if (!view) return null;
  const cities = starts.map((s) => (
    <MapMarker key={s.code} at={s}>
      <span className="pointer-events-none relative z-2 size-2.5 rounded-[2px] bg-[#18181b] shadow-[0_0_0_2px_#fff]">
        <b
          className={cn(
            "absolute top-1/2 -translate-y-1/2 font-mono text-[11px] leading-3 font-medium tracking-[.06em] text-[#18181b]",
            project(view, size, s).x > size.w - START_LABEL_WIDTH ? "right-full mr-[5px]" : "left-full ml-[5px]",
          )}
        >
          {s.code}
        </b>
      </span>
    </MapMarker>
  ));
  const tripMarkers = items.map(({ t, at }) => {
    const p = project(view, size, at);
    const nearStart = starts.map((s) => project(view, size, s)).some((s) => Math.abs(s.x - p.x) < 130 && Math.abs(s.y - p.y) < 120);
    // The width from the number of letters; short names have thresholds from the mockup
    const labelWidth = Math.min(MAX_LABEL_WIDTH, t.trip.title.length * 7 + 60);
    const onLeft = p.x > Math.max(100, labelWidth) && (p.x > size.w - Math.max(130, labelWidth) || nearStart);
    return (
      <MapMarker key={t.trip.id} at={at}>
        <button
          type="button"
          aria-pressed={selected === t.trip.id}
          aria-label={`Wybierz wyjazd: ${t.trip.title}, ${whenText(t.trip, today)}`}
          title={`${t.trip.title} · ${whenShort(t)}`}
          onClick={() => onPick(t)}
          style={{ "--tc": t.trip.color } as CSSProperties}
          className={cn(
            "group/marker relative z-3 size-3.5 after:absolute after:-inset-[5px] cursor-pointer rounded-[3px] border-0 bg-(--tc) p-0 shadow-[0_0_0_2px_#fff,0_1px_3px_rgba(0,0,0,.3)] outline-offset-3 outline-[#18181b] hover:z-5 focus-visible:z-5 focus-visible:outline-2 aria-pressed:z-4 aria-pressed:opacity-100 aria-pressed:shadow-[0_0_0_2px_#fff,0_0_0_4px_var(--tc)]",
            t.state === "past" && "opacity-95",
          )}
        >
          <span
            className={cn(
              "absolute top-1/2 flex h-[22px] w-max max-w-[185px] -translate-y-1/2 rounded-[5px] border border-black/[.07] bg-white px-[7px] text-xs leading-5 font-medium whitespace-nowrap text-[#18181b] shadow-[0_1px_2px_rgba(0,0,0,.06)] group-hover/marker:border-black/20 group-aria-pressed/marker:border-[#18181b] group-aria-pressed/marker:bg-[#18181b] group-aria-pressed/marker:text-white",
              onLeft ? "right-full mr-1.5" : "left-full ml-1.5",
            )}
          >
            <span className="truncate">{t.trip.title}</span>
            <small className="ml-[5px] flex-none font-mono text-[11px] font-normal text-muted-foreground group-aria-pressed/marker:text-[#a1a1aa]">{whenShort(t)}</small>
          </span>
        </button>
      </MapMarker>
    );
  });
  return (
    <>
      {cities}
      {tripMarkers}
    </>
  );
}
