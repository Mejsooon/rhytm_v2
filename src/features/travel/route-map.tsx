"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { Bed, CarFront, Footprints, MapPin } from "lucide-react";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { HEADER, PANEL } from "@/features/projects/portfolio-side";
import { plPlural } from "@/features/sport/model";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { cn } from "@/lib/utils";
import { BaseMap, MapMarker, useMapSize, useMapView, type MapLine } from "./base-map";
import { dayColor, KIND_ICON, rowsText } from "./day-plan";
import { boundsOf, project, type MapSize } from "./map-math";
import { dayPoints, dayRoute, dayText, hasMap, kmText, mapMarks, nights, placeKey, rangeText, routeCodes, timeText, tripDays, tripMoney, type LatLon, type PointKind, type TripPage } from "./model";
import type { Travel } from "./routes";

const PADDING = 60;

type Marker = { key: string; at: LatLon; number: number | null; kind: PointKind; color: string; label: string; aria: string; lines: string[] };

// The side of the marker where its label fits; null = it does not fit, so we hide it. A label does not cover other
// labels or markers and stays inside the map. Earlier markers go first.
export function placeLabels(marks: { x: number; y: number; label: string; half: number }[], size: MapSize): ("right" | "left" | null)[] {
  type Box = { x1: number; x2: number; y1: number; y2: number };
  const squares = marks.map((m): Box => ({ x1: m.x - m.half, x2: m.x + m.half, y1: m.y - m.half, y2: m.y + m.half }));
  const labels: Box[] = [];
  const overlaps = (a: Box, b: Box) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
  return marks.map((m, i) => {
    // The width from the number of letters, at most 178 px as in the label style
    const width = Math.min(178, m.label.length * 6.6 + 32) + 6;
    for (const side of ["right", "left"] as const) {
      const x1 = side === "right" ? m.x + m.half : m.x - m.half - width;
      const box = { x1, x2: x1 + width, y1: m.y - 11, y2: m.y + 11 };
      if (box.x1 < 4 || box.x2 > size.w - 4 || labels.some((label) => overlaps(label, box)) || squares.some((square, j) => j !== i && overlaps(square, box))) continue;
      labels.push(box);
      return side;
    }
    return null;
  });
}

export function RouteMap({
  page,
  day,
  selected,
  hovered,
  onDay,
  onSelect,
  onHover,
  onTravel,
}: {
  page: TripPage;
  // null = all days
  day: number | null;
  // placeKey values
  selected: string | null;
  hovered: string | null;
  onDay: (day: number | null) => void;
  onSelect: (key: string | null) => void;
  onHover: (key: string | null) => void;
  // null = the default mode
  onTravel: (pointIds: string[], travel: Travel | null, message: string) => void;
}) {
  const { data, currency, clock, timezone } = page;
  const { trip, points, bookings } = data;
  const days = tripDays(trip);
  const allDays = days.map((d) => d.day);
  const visibleDays = day === null ? allDays : [day];
  const dayLabel = (n: number) => `Dzień ${n} · ${dayText(days[n - 1].date)}`;
  const routes = new Map(allDays.map((n) => [n, dayRoute(data, n)]));

  const markers = mapMarks(data, visibleDays).map((m): Marker => {
    const p = points.find((x) => x.id === m.pointId)!;
    const time = p.startMin === null ? "" : timeText(p.startMin, clock);
    const name = `${m.title}${m.noAddress ? " · bez adresu" : ""}`;
    return {
      key: placeKey(trip, p),
      at: m.at,
      number: m.number,
      kind: p.kind,
      color: dayColor(m.day),
      label: name,
      aria: [name, dayLabel(m.day), time].filter(Boolean).join(", "),
      lines: [[dayLabel(m.day), time].filter(Boolean).join(" · "), p.cost ? `koszt ${tripMoney(p.cost, currency)}` : "bez kosztu"],
    };
  });
  // The stay is last: its label has the lowest priority
  if (trip.stayAt) {
    const [term, name] = [rangeText(trip.start, trip.end), trip.stay || "Nocleg"];
    markers.push({
      key: "bed",
      at: trip.stayAt,
      number: null,
      kind: "bed",
      color: "#18181b",
      label: trip.stay ? `${name} · nocleg` : name,
      aria: `Nocleg ${trip.stay}, ${term}`,
      lines: [[term, plPlural(nights(trip), "noc", "noce", "nocy"), trip.stayAddress].filter(Boolean).join(" · "), "nocleg na cały wyjazd"],
    });
  }

  // The same leg there and back is drawn once. A road route starts and ends at the markers, not at the nearest street.
  const lines = new Map<string, MapLine>();
  for (const n of visibleDays) {
    for (const l of routes.get(n)!.legs) {
      const id = `${n}:${[l.from, l.to].map((x) => `${x.lat},${x.lon}`).sort().join("|")}:${l.travel}`;
      lines.set(id, { id, coords: [[l.from.lon, l.from.lat], ...(l.line ?? []), [l.to.lon, l.to.lat]], color: dayColor(n), dashed: l.line === null, dotted: l.line !== null && l.travel === "walk" });
    }
  }
  const legs = visibleDays.flatMap((n) => routes.get(n)!.legs);
  // The mode shared by all visible legs; with mixed ones no button is pressed
  const commonTravel = legs.length && legs.every((l) => l.travel === legs[0].travel) ? legs[0].travel : "";
  const scopeText = day === null ? "cały wyjazd" : `dzień ${day}`;

  // A day without places and without a stay shows the whole trip
  const hasPoints = hasMap(data);
  const bounds = boundsOf([...markers.map((marker) => marker.at), ...(markers.length ? legs.flatMap((l) => l.line ?? []).map(([lon, lat]) => ({ lat, lon })) : [])]) ?? boundsOf(mapMarks(data, allDays).map((m) => m.at));

  const km = day === null ? [...routes.values()].reduce((a, t) => a + t.km, 0) : routes.get(day)!.km;
  const flight = bookings.find((b) => b.kind === "flight");
  const codes = flight && (routeCodes(flight.title) ?? routeCodes(trip.route));
  const noFlightNote = flight ? ` · bez lotu${codes ? ` ${codes.join(" ⇄ ")}` : ""}` : "";
  const footer = !km ? (day === null ? "Trasa policzy się z punktów planu" : `${dayLabel(day)} · bez trasy`) : day === null ? `Cała trasa na miejscu ≈ ${kmText(km)}${noFlightNote}` : `Odległość dnia ≈ ${kmText(km)} · ${dayLabel(day)}`;

  // On a long trip the chosen day stays visible in the switch and the legend; the page does not scroll
  const daySwitch = useRef<HTMLDivElement>(null);
  const legend = useRef<HTMLDivElement>(null);
  useEffect(() => {
    for (const container of [daySwitch.current, legend.current]) {
      const el = container?.querySelector<HTMLElement>(`[data-day="${day ?? "all"}"]`);
      if (container && el) container.scrollTo?.({ left: el.offsetLeft - (container.clientWidth - el.offsetWidth) / 2, behavior: "smooth" });
    }
  }, [day]);

  return (
    <section aria-labelledby="mp-t" className={cn(PANEL, "min-w-0 overflow-hidden [animation-delay:90ms]")}>
      <div className={HEADER}>
        <span id="mp-t" className="kk whitespace-nowrap">
          {":: 02 · "}
          <b>Mapa trasy</b>
        </span>
        <div ref={daySwitch} className="relative min-w-0 overflow-x-auto [scrollbar-width:none]">
          <ToggleGroup type="single" aria-label="Dzień na mapie" value={String(day ?? "all")} onValueChange={(v) => v && onDay(v === "all" ? null : Number(v))} className={cn(SEG, "w-max")}>
            {[null, ...allDays].map((n) => (
              <ToggleGroupItem key={n ?? "all"} value={String(n ?? "all")} data-day={n ?? "all"} aria-label={n === null ? "Wszystkie" : `Dzień ${n}`} className={cn(SEG_ITEM, "h-8 gap-[7px] px-2.5 text-[13px]")}>
                <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: n === null ? "#18181b" : dayColor(n) }} />
                {n === null ? "Wszystkie" : days.length > 5 ? `D${n}` : `Dzień ${n}`}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </div>

      {hasPoints && bounds ? (
        <>
          <div className="relative">
          <BaseMap style="streets" look="route" interactive pageScroll bounds={bounds} padding={PADDING} lines={[...lines.values()]} label={day === null ? "Mapa trasy: wszystkie dni" : `Mapa trasy: ${dayLabel(day)}`} className="h-[490px] border-b border-black/[.07]">
            <Markers items={markers} selected={selected} hovered={hovered} onSelect={onSelect} onHover={onHover} />
          </BaseMap>
            {legs.length > 0 && (
              <ToggleGroup
                type="single"
                aria-label={`Jak się poruszasz: ${scopeText}`}
                value={commonTravel}
                // A second click returns to the default: near on foot, farther by car
                onValueChange={(v) => onTravel(legs.map((l) => l.pointId), (v || null) as Travel | null, `Trasa, ${scopeText}: ${v === "walk" ? "pieszo" : v === "car" ? "samochodem" : "blisko pieszo, dalej samochodem"}`)}
                className={cn(SEG, "absolute top-2.5 left-2.5 z-10 bg-white shadow-[0_1px_2px_rgba(0,0,0,.1)]")}
              >
                {([["walk", "Pieszo", Footprints], ["car", "Samochodem", CarFront]] as const).map(([v, name, Icon]) => (
                  <ToggleGroupItem key={v} value={v} className={cn(SEG_ITEM, "h-[30px] gap-1.5 px-2.5 text-[12.5px]")}>
                    <Icon aria-hidden="true" className="size-3.5" />
                    {name}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            )}
          </div>
          <div ref={legend} className="relative grid auto-cols-[minmax(146px,1fr)] grid-flow-col overflow-x-auto">
            {days.map((d) => {
              const rows = dayPoints(data, d.day, timezone);
              const t = routes.get(d.day)!;
              const isCurrent = day === d.day;
              return (
                <button
                  key={d.day}
                  type="button"
                  data-day={d.day}
                  aria-pressed={isCurrent}
                  onClick={() => onDay(isCurrent ? null : d.day)}
                  className={cn(
                    "flex min-w-0 cursor-pointer flex-col items-start gap-[3px] border-0 border-l border-black/[.07] bg-transparent px-4 py-3 text-left outline-none first:border-l-0 first:pl-6 last:pr-6 hover:bg-[#fafaf8] focus-visible:shadow-focus-inset *:max-w-full",
                    isCurrent ? "bg-[#f4f4f3] shadow-[inset_0_-2px_0_#18181b] hover:bg-[#f4f4f3]" : day !== null && "opacity-80",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: dayColor(d.day) }} />
                    <b className="truncate text-[12.5px] font-semibold">{`Dzień ${d.day}`}</b>
                  </span>
                  <span className="truncate text-[12.5px] text-[#52525b]">
                    {rows.length ? `${rowsText(rows.filter((r) => r.point)) || "lot"} · ${tripMoney(rows.reduce((a, r) => a + (r.point?.cost ?? 0), 0), currency)}` : "pusty · dodaj plan"}
                  </span>
                  <span className="truncate font-mono text-[11px] text-muted-foreground">{`${dayText(d.date)}${t.km ? ` · ${kmText(t.km)}` : ""}`}</span>
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <div className="flex h-[220px] flex-col items-center justify-center gap-1 border-b border-black/[.07] bg-[#fafaf8] px-6 text-center text-[13.5px] text-muted-foreground">
          <MapPin aria-hidden="true" className="size-[22px]" strokeWidth={1.75} />
          <b className="mt-1.5 text-[14.5px] font-medium text-[#18181b]">Mapa czeka na pierwsze miejsce</b>
          <span>Pojawi się, gdy dodasz nocleg z adresem albo punkt planu z miejscem.</span>
        </div>
      )}

      <p className={cn("m-0 flex items-center justify-between gap-3 px-6 py-3 font-mono text-[11.5px] leading-5 text-muted-foreground", hasPoints && "border-t border-black/[.07]")}>
        <span className="truncate">{footer}</span>
        <span className="inline-flex flex-none items-center gap-1.5">
          <i aria-hidden="true" className="w-[18px] border-t-[3px] border-dotted border-[#52525b]" />
          pieszo
          <i aria-hidden="true" className="ml-1.5 w-[18px] border-t-2 border-[#52525b]" />
          samochodem
          <i aria-hidden="true" className="ml-1.5 w-[18px] border-t-2 border-dashed border-[#52525b]" />
          linia prosta
        </span>
      </p>
    </section>
  );
}

// Counted for the current view: after zooming in, labels that overlapped from afar fit
function Markers({ items, selected, hovered, onSelect, onHover }: { items: Marker[]; selected: string | null; hovered: string | null; onSelect: (key: string | null) => void; onHover: (key: string | null) => void }) {
  const size = useMapSize();
  const view = useMapView();
  if (!view) return null;
  const boxes = items.map((marker) => ({ ...project(view, size, marker.at), label: marker.label, half: marker.number === null ? 17 : 13 }));
  const sides = placeLabels(boxes, size);
  return items.map((marker, i) => {
    const active = marker.key === selected || marker.key === hovered;
    const { x, y } = boxes[i];
    const Icon = KIND_ICON[marker.kind];
    return (
      <MapMarker key={`${marker.key}:${marker.number}`} at={marker.at}>
        <button
          type="button"
          aria-label={marker.aria}
          aria-pressed={marker.key === selected}
          onClick={() => onSelect(marker.key === selected ? null : marker.key)}
          onMouseEnter={() => onHover(marker.key)}
          onMouseLeave={() => onHover(null)}
          style={{ "--c": marker.color } as CSSProperties}
          className={cn("group/marker relative cursor-pointer border-0 bg-transparent p-0 outline-none hover:z-[9] focus-visible:z-[9]", marker.number === null ? "z-[3] size-[30px]" : "z-[2] size-[22px] after:absolute after:-inset-px", active && "z-[9]")}
        >
          <span
            className={cn(
              "grid size-full place-items-center bg-[var(--c)] font-mono text-[11px] leading-none font-semibold text-white shadow-[0_0_0_2px_#fff,0_1px_4px_rgba(0,0,0,.25)] transition-shadow group-hover/marker:shadow-[0_0_0_2px_#fff,0_0_0_4px_var(--c)] group-focus-visible/marker:shadow-[0_0_0_2px_#fff,0_0_0_4px_var(--c)]",
              marker.number === null ? "rounded-[6px]" : "rounded-[4px]",
              active && "shadow-[0_0_0_2px_#fff,0_0_0_4px_var(--c)]",
            )}
          >
            {marker.number ?? <Bed aria-hidden="true" className="size-[15px]" />}
          </span>
          {sides[i] && (
            <span
              className={cn(
                "absolute top-1/2 flex h-5 max-w-[178px] -translate-y-1/2 items-center gap-[5px] rounded-[4px] border border-black/[.07] bg-white/95 px-1.5 text-[11.5px] font-medium whitespace-nowrap text-[#18181b] shadow-[0_1px_2px_rgba(0,0,0,.05)]",
                sides[i] === "right" ? "left-[calc(100%+6px)]" : "right-[calc(100%+6px)]",
              )}
            >
              <Icon aria-hidden="true" className="size-[11px] flex-none text-muted-foreground" />
              <span className="truncate">{marker.label}</span>
            </span>
          )}
          <span
            className={cn(
              "pointer-events-none absolute hidden w-max max-w-[240px] flex-col gap-0.5 rounded-[6px] bg-[#18181b] px-3 py-1.5 text-left text-xs leading-4 text-[#d4d4d8] group-hover/marker:flex group-focus-visible/marker:flex",
              active && "flex",
              y < 120 ? "top-[calc(100%+10px)]" : "bottom-[calc(100%+10px)]",
              x < 130 ? "-left-1.5" : x > size.w - 130 ? "-right-1.5" : "left-1/2 -translate-x-1/2",
            )}
          >
            <b className="text-[12.5px] font-semibold text-[#fafafa]">{marker.label}</b>
            {marker.lines.map((l) => (
              <span key={l}>{l}</span>
            ))}
          </span>
        </button>
      </MapMarker>
    );
  });
}
