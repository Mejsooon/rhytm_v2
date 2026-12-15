"use client";

// Mapa trasy dzień po dniu (CMTrip, panel 02): numerowane punkty, nocleg, odcinki pieszo i dojazd, legenda dni.
import { useEffect, useRef, type CSSProperties } from "react";
import { Bed, CarFront, Footprints, MapPin } from "lucide-react";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { NAGLOWEK, PANEL } from "@/features/projects/portfolio-side";
import { plPlural } from "@/features/sport/model";
import { SEG, SEG_ITEM } from "@/features/sport/sport-filters";
import { cn } from "@/lib/utils";
import { BaseMap, MapMarker, useMapSize, useMapView, type MapLine } from "./base-map";
import { dayColor, KIND_ICON, rowsText } from "./day-plan";
import { boundsOf, project, type MapSize } from "./map-math";
import { dayPoints, dayRoute, dayText, hasMap, kmText, mapMarks, nights, placeKey, rangeText, routeCodes, timeText, tripDays, tripZl, type LatLon, type PointKind, type TripPage } from "./model";
import type { Travel } from "./routes";

const ODSTEP = 60;

type Znacznik = { key: string; at: LatLon; number: number | null; kind: PointKind; color: string; label: string; aria: string; lines: string[] };

// Po której stronie znacznika zmieści się jego opis; null = opis się nie mieści, więc go chowamy.
// Opis nie nachodzi na inne opisy i znaczniki ani nie wychodzi poza mapę. Wcześniejsze znaczniki mają pierwszeństwo.
export function placeLabels(marks: { x: number; y: number; label: string; half: number }[], size: MapSize): ("right" | "left" | null)[] {
  type Pole = { x1: number; x2: number; y1: number; y2: number };
  const kwadraty = marks.map((m): Pole => ({ x1: m.x - m.half, x2: m.x + m.half, y1: m.y - m.half, y2: m.y + m.half }));
  const opisy: Pole[] = [];
  const nachodzi = (a: Pole, b: Pole) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
  return marks.map((m, i) => {
    // Szerokość z liczby liter, najwyżej 178 px jak w stylu opisu
    const w = Math.min(178, m.label.length * 6.6 + 32) + 6;
    for (const strona of ["right", "left"] as const) {
      const x1 = strona === "right" ? m.x + m.half : m.x - m.half - w;
      const pole = { x1, x2: x1 + w, y1: m.y - 11, y2: m.y + 11 };
      if (pole.x1 < 4 || pole.x2 > size.w - 4 || opisy.some((o) => nachodzi(o, pole)) || kwadraty.some((k, j) => j !== i && nachodzi(k, pole))) continue;
      opisy.push(pole);
      return strona;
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
  // null = wszystkie dni
  day: number | null;
  // klucze miejsc z placeKey
  selected: string | null;
  hovered: string | null;
  onDay: (day: number | null) => void;
  onSelect: (key: string | null) => void;
  onHover: (key: string | null) => void;
  // Dojazd do punktów widocznych na mapie; null = domyślnie
  onTravel: (pointIds: string[], travel: Travel | null, opis: string) => void;
}) {
  const { data, currency, clock, timezone } = page;
  const { trip, points, bookings } = data;
  const dni = tripDays(trip);
  const wszystkie = dni.map((d) => d.day);
  const widoczne = day === null ? wszystkie : [day];
  const opisDnia = (n: number) => `Dzień ${n} · ${dayText(dni[n - 1].date)}`;
  const trasy = new Map(wszystkie.map((n) => [n, dayRoute(data, n)]));

  const znaczniki = mapMarks(data, widoczne).map((m): Znacznik => {
    const p = points.find((x) => x.id === m.pointId)!;
    const godzina = p.startMin === null ? "" : timeText(p.startMin, clock);
    const nazwa = `${m.title}${m.noAddress ? " · bez adresu" : ""}`;
    return {
      key: placeKey(trip, p),
      at: m.at,
      number: m.number,
      kind: p.kind,
      color: dayColor(m.day),
      label: nazwa,
      aria: [nazwa, opisDnia(m.day), godzina].filter(Boolean).join(", "),
      lines: [[opisDnia(m.day), godzina].filter(Boolean).join(" · "), p.cost ? `koszt ${tripZl(p.cost, currency)}` : "bez kosztu"],
    };
  });
  // Nocleg na końcu: jego opis ma najniższy priorytet
  if (trip.stayAt) {
    const [termin, nazwa] = [rangeText(trip.start, trip.end), trip.stay || "Nocleg"];
    znaczniki.push({
      key: "bed",
      at: trip.stayAt,
      number: null,
      kind: "bed",
      color: "#18181b",
      label: trip.stay ? `${nazwa} · nocleg` : nazwa,
      aria: `Nocleg ${trip.stay}, ${termin}`,
      lines: [[termin, plPlural(nights(trip), "noc", "noce", "nocy"), trip.stayAddress].filter(Boolean).join(" · "), "nocleg na cały wyjazd"],
    });
  }

  // Ten sam odcinek tam i z powrotem rysuje się raz. Trasa po drogach zaczyna się i kończy przy znacznikach, a nie przy najbliższej ulicy.
  const linie = new Map<string, MapLine>();
  for (const n of widoczne) {
    for (const l of trasy.get(n)!.legs) {
      const id = `${n}:${[l.from, l.to].map((x) => `${x.lat},${x.lon}`).sort().join("|")}:${l.travel}`;
      linie.set(id, { id, coords: [[l.from.lon, l.from.lat], ...(l.line ?? []), [l.to.lon, l.to.lat]], color: dayColor(n), dashed: l.line === null, dotted: l.line !== null && l.travel === "walk" });
    }
  }
  const odcinki = widoczne.flatMap((n) => trasy.get(n)!.legs);
  // Sposób wspólny dla wszystkich widocznych odcinków; przy mieszanych żaden przycisk nie jest wciśnięty
  const wspolny = odcinki.length && odcinki.every((l) => l.travel === odcinki[0].travel) ? odcinki[0].travel : "";
  const zakres = day === null ? "cały wyjazd" : `dzień ${day}`;

  // Dzień bez miejsc i bez noclegu pokazuje cały wyjazd
  const mapa = hasMap(data);
  const kadr = boundsOf([...znaczniki.map((z) => z.at), ...(znaczniki.length ? odcinki.flatMap((l) => l.line ?? []).map(([lon, lat]) => ({ lat, lon })) : [])]) ?? boundsOf(mapMarks(data, wszystkie).map((m) => m.at));

  const km = day === null ? [...trasy.values()].reduce((a, t) => a + t.km, 0) : trasy.get(day)!.km;
  const lot = bookings.find((b) => b.kind === "flight");
  const kody = lot && (routeCodes(lot.title) ?? routeCodes(trip.route));
  const bezLotu = lot ? ` · bez lotu${kody ? ` ${kody.join(" ⇄ ")}` : ""}` : "";
  const stopka = !km ? (day === null ? "Trasa policzy się z punktów planu" : `${opisDnia(day)} · bez trasy`) : day === null ? `Cała trasa na miejscu ≈ ${kmText(km)}${bezLotu}` : `Odległość dnia ≈ ${kmText(km)} · ${opisDnia(day)}`;

  // Przy długim wyjeździe wybrany dzień zostaje widoczny w przełączniku i legendzie; strona się nie przewija
  const przelacznik = useRef<HTMLDivElement>(null);
  const legenda = useRef<HTMLDivElement>(null);
  useEffect(() => {
    for (const pudlo of [przelacznik.current, legenda.current]) {
      const el = pudlo?.querySelector<HTMLElement>(`[data-dzien="${day ?? "all"}"]`);
      if (pudlo && el) pudlo.scrollTo?.({ left: el.offsetLeft - (pudlo.clientWidth - el.offsetWidth) / 2, behavior: "smooth" });
    }
  }, [day]);

  return (
    <section aria-labelledby="mp-t" className={cn(PANEL, "min-w-0 overflow-hidden [animation-delay:90ms]")}>
      <div className={NAGLOWEK}>
        <span id="mp-t" className="kk whitespace-nowrap">
          {":: 02 · "}
          <b>Mapa trasy</b>
        </span>
        <div ref={przelacznik} className="relative min-w-0 overflow-x-auto [scrollbar-width:none]">
          <ToggleGroup type="single" aria-label="Dzień na mapie" value={String(day ?? "all")} onValueChange={(v) => v && onDay(v === "all" ? null : Number(v))} className={cn(SEG, "w-max")}>
            {[null, ...wszystkie].map((n) => (
              <ToggleGroupItem key={n ?? "all"} value={String(n ?? "all")} data-dzien={n ?? "all"} aria-label={n === null ? "Wszystkie" : `Dzień ${n}`} className={cn(SEG_ITEM, "h-8 gap-[7px] px-2.5 text-[13px]")}>
                <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: n === null ? "#18181b" : dayColor(n) }} />
                {n === null ? "Wszystkie" : dni.length > 5 ? `D${n}` : `Dzień ${n}`}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </div>

      {mapa && kadr ? (
        <>
          <div className="relative">
          <BaseMap style="streets" look="route" interactive pageScroll bounds={kadr} padding={ODSTEP} lines={[...linie.values()]} label={day === null ? "Mapa trasy: wszystkie dni" : `Mapa trasy: ${opisDnia(day)}`} className="h-[490px] border-b border-black/[.07]">
            <Znaczniki items={znaczniki} selected={selected} hovered={hovered} onSelect={onSelect} onHover={onHover} />
          </BaseMap>
            {odcinki.length > 0 && (
              <ToggleGroup
                type="single"
                aria-label={`Jak się poruszasz: ${zakres}`}
                value={wspolny}
                // Drugie kliknięcie wraca do domyślnego: blisko pieszo, dalej samochodem
                onValueChange={(v) => onTravel(odcinki.map((l) => l.pointId), (v || null) as Travel | null, `Trasa, ${zakres}: ${v === "walk" ? "pieszo" : v === "car" ? "samochodem" : "blisko pieszo, dalej samochodem"}`)}
                className={cn(SEG, "absolute top-2.5 left-2.5 z-10 bg-white shadow-[0_1px_2px_rgba(0,0,0,.1)]")}
              >
                {([["walk", "Pieszo", Footprints], ["car", "Samochodem", CarFront]] as const).map(([v, nazwa, Ikona]) => (
                  <ToggleGroupItem key={v} value={v} className={cn(SEG_ITEM, "h-[30px] gap-1.5 px-2.5 text-[12.5px]")}>
                    <Ikona aria-hidden="true" className="size-3.5" />
                    {nazwa}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            )}
          </div>
          <div ref={legenda} className="relative grid auto-cols-[minmax(146px,1fr)] grid-flow-col overflow-x-auto">
            {dni.map((d) => {
              const wiersze = dayPoints(data, d.day, timezone);
              const t = trasy.get(d.day)!;
              const ten = day === d.day;
              return (
                <button
                  key={d.day}
                  type="button"
                  data-dzien={d.day}
                  aria-pressed={ten}
                  onClick={() => onDay(ten ? null : d.day)}
                  className={cn(
                    "flex min-w-0 cursor-pointer flex-col items-start gap-[3px] border-0 border-l border-black/[.07] bg-transparent px-4 py-3 text-left outline-none first:border-l-0 first:pl-6 last:pr-6 hover:bg-[#fafaf8] focus-visible:shadow-focus-inset *:max-w-full",
                    ten ? "bg-[#f4f4f3] shadow-[inset_0_-2px_0_#18181b] hover:bg-[#f4f4f3]" : day !== null && "opacity-80",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <i aria-hidden="true" className="size-2 flex-none rounded-[2px]" style={{ background: dayColor(d.day) }} />
                    <b className="truncate text-[12.5px] font-semibold">{`Dzień ${d.day}`}</b>
                  </span>
                  <span className="truncate text-[12.5px] text-[#52525b]">
                    {wiersze.length ? `${rowsText(wiersze.filter((r) => r.point)) || "lot"} · ${tripZl(wiersze.reduce((a, r) => a + (r.point?.cost ?? 0), 0), currency)}` : "pusty · dodaj plan"}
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

      <p className={cn("m-0 flex items-center justify-between gap-3 px-6 py-3 font-mono text-[11.5px] leading-5 text-muted-foreground", mapa && "border-t border-black/[.07]")}>
        <span className="truncate">{stopka}</span>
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

// Strony opisów liczą się dla bieżącego widoku: po przybliżeniu mieszczą się te, które z daleka na siebie nachodziły
function Znaczniki({ items, selected, hovered, onSelect, onHover }: { items: Znacznik[]; selected: string | null; hovered: string | null; onSelect: (key: string | null) => void; onHover: (key: string | null) => void }) {
  const size = useMapSize();
  const cel = useMapView();
  if (!cel) return null;
  const miejsca = items.map((z) => ({ ...project(cel, size, z.at), label: z.label, half: z.number === null ? 17 : 13 }));
  const strony = placeLabels(miejsca, size);
  return items.map((z, i) => {
    const wlaczony = z.key === selected || z.key === hovered;
    const { x, y } = miejsca[i];
    const Ikona = KIND_ICON[z.kind];
    return (
      <MapMarker key={`${z.key}:${z.number}`} at={z.at}>
        <button
          type="button"
          aria-label={z.aria}
          aria-pressed={z.key === selected}
          onClick={() => onSelect(z.key === selected ? null : z.key)}
          onMouseEnter={() => onHover(z.key)}
          onMouseLeave={() => onHover(null)}
          style={{ "--c": z.color } as CSSProperties}
          className={cn("group/zn relative cursor-pointer border-0 bg-transparent p-0 outline-none hover:z-[9] focus-visible:z-[9]", z.number === null ? "z-[3] size-[30px]" : "z-[2] size-[22px] after:absolute after:-inset-px", wlaczony && "z-[9]")}
        >
          <span
            className={cn(
              "grid size-full place-items-center bg-[var(--c)] font-mono text-[11px] leading-none font-semibold text-white shadow-[0_0_0_2px_#fff,0_1px_4px_rgba(0,0,0,.25)] transition-shadow group-hover/zn:shadow-[0_0_0_2px_#fff,0_0_0_4px_var(--c)] group-focus-visible/zn:shadow-[0_0_0_2px_#fff,0_0_0_4px_var(--c)]",
              z.number === null ? "rounded-[6px]" : "rounded-[4px]",
              wlaczony && "shadow-[0_0_0_2px_#fff,0_0_0_4px_var(--c)]",
            )}
          >
            {z.number ?? <Bed aria-hidden="true" className="size-[15px]" />}
          </span>
          {strony[i] && (
            <span
              className={cn(
                "absolute top-1/2 flex h-5 max-w-[178px] -translate-y-1/2 items-center gap-[5px] rounded-[4px] border border-black/[.07] bg-white/95 px-1.5 text-[11.5px] font-medium whitespace-nowrap text-[#18181b] shadow-[0_1px_2px_rgba(0,0,0,.05)]",
                strony[i] === "right" ? "left-[calc(100%+6px)]" : "right-[calc(100%+6px)]",
              )}
            >
              <Ikona aria-hidden="true" className="size-[11px] flex-none text-muted-foreground" />
              <span className="truncate">{z.label}</span>
            </span>
          )}
          <span
            className={cn(
              "pointer-events-none absolute hidden w-max max-w-[240px] flex-col gap-0.5 rounded-[6px] bg-[#18181b] px-3 py-1.5 text-left text-xs leading-4 text-[#d4d4d8] group-hover/zn:flex group-focus-visible/zn:flex",
              wlaczony && "flex",
              y < 120 ? "top-[calc(100%+10px)]" : "bottom-[calc(100%+10px)]",
              x < 130 ? "-left-1.5" : x > size.w - 130 ? "-right-1.5" : "left-1/2 -translate-x-1/2",
            )}
          >
            <b className="text-[12.5px] font-semibold text-[#fafafa]">{z.label}</b>
            {z.lines.map((l) => (
              <span key={l}>{l}</span>
            ))}
          </span>
        </button>
      </MapMarker>
    );
  });
}
