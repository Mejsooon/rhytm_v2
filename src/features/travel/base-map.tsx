"use client";

// Mapa Podróży: podkład z MapLibre (OpenStreetMap przez OpenFreeMap), a siatka, linie i znaczniki są nasze.
// Liczymy je tą samą projekcją, więc bez WebGL, bez internetu i w testach zostają na swoich miejscach.
import { createContext, useContext, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore, type PointerEvent as ZdarzenieWskaznika, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Maximize2 } from "lucide-react";
import type { Map as Mapa } from "maplibre-gl";

import { cn } from "@/lib/utils";
import { clampZoom, fitView, mapGrid, mapScale, MAX_ZOOM, project, unproject, type MapBounds, type MapSize, type MapView } from "./map-math";
import { MAP_STYLES } from "./map-styles";
import type { LatLon } from "./model";

export type { MapBounds };
export type MapLine = { id: string; coords: [lon: number, lat: number][]; color: string; dashed: boolean; dotted?: boolean; dim?: boolean };

const PODPIS = [
  ["OpenFreeMap", "https://openfreemap.org"],
  ["© OpenMapTiles", "https://www.openmaptiles.org/"],
  ["© OpenStreetMap", "https://www.openstreetmap.org/copyright"],
] as const;

const Widok = createContext<{ view: MapView; size: MapSize } | null>(null);
// Rozmiar, dopóki przeglądarka go nie zna (jsdom)
const ZASTEPCZY: MapSize = { w: 600, h: 400 };
// Rozmiar mapy w pikselach dla elementów wewnątrz <BaseMap>, np. żeby wybrać stronę opisu
export const useMapSize = (): MapSize => useContext(Widok)?.size ?? ZASTEPCZY;
// Bieżący widok, także w trakcie przesuwania; null poza mapą
export const useMapView = (): MapView | null => useContext(Widok)?.view ?? null;

export function BaseMap({
  style,
  bounds,
  padding = 24,
  interactive = false,
  pageScroll = false,
  look = "route",
  lines = [],
  onClick,
  className,
  label,
  children,
}: {
  // outline: ląd, woda i siatka bez nazw; streets: ulice i nazwy
  style: "outline" | "streets";
  // Zmiana obszaru płynnie przesuwa widok
  bounds: MapBounds;
  padding?: number;
  // Przesuwanie, przybliżanie kółkiem i przyciski + −
  interactive?: boolean;
  // Mapa na przewijanej stronie: kółko przybliża dopiero z Ctrl, a obok + − jest powrót do całego obszaru
  pageScroll?: boolean;
  // Wygląd linii, podziałki i strzałki N na konturze: mapa wyjazdów (CMTravel) albo mapa trasy (CMTrip)
  look?: "overview" | "route";
  lines?: MapLine[];
  // Klik w mapę poza znacznikiem
  onClick?: (p: LatLon) => void;
  className?: string;
  label: string;
  // Znaczniki: <MapMarker>
  children?: ReactNode;
}) {
  const pudlo = useRef<HTMLDivElement>(null);
  const podklad = useRef<HTMLDivElement>(null);
  const mapa = useRef<Mapa | null>(null);
  const nacisk = useRef<{ x: number; y: number } | null>(null);

  // „szer×wys”; pusty na serwerze i przed pierwszym pomiarem
  const wymiar = useSyncExternalStore(
    (zmiana) => {
      const obserwator = new ResizeObserver(zmiana);
      if (pudlo.current) obserwator.observe(pudlo.current);
      return () => obserwator.disconnect();
    },
    () => (pudlo.current ? `${pudlo.current.clientWidth}x${pudlo.current.clientHeight}` : ""),
    () => "",
  );
  const [w, h] = wymiar.split("x").map(Number);
  const size = w && h ? { w, h } : ZASTEPCZY;
  const cel = fitView(bounds, size, padding);
  const kadr = [cel.lat, cel.lon, cel.zoom].map((n) => n.toFixed(6)).join();

  // Widok z MapLibre (kadr null) albo z przycisków bez podkładu (ważny, dopóki kadr się nie zmieni)
  const [ruch, setRuch] = useState<{ view: MapView; kadr: string | null } | null>(null);
  const view = ruch && (ruch.kadr === null || ruch.kadr === kadr) ? ruch.view : cel;

  const start = useEffectEvent(() => view);
  const oddaj = useEffectEvent(() => setRuch((r) => r && { ...r, kadr }));
  const gotowa = wymiar !== "";

  // Podkład powstaje po wejściu na ekran i znika razem z nim, także gdy <Activity> tylko go chowa
  useEffect(() => {
    if (!gotowa || !podklad.current || !("WebGL2RenderingContext" in window)) return;
    const container = podklad.current;
    let koniec = false;
    let m: Mapa | undefined;
    void import("maplibre-gl")
      .then((gl) => {
        if (koniec) return;
        gl.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
        const v = start();
        const nowa = new gl.Map({
          container,
          style: MAP_STYLES[style],
          center: [v.lon, v.lat],
          zoom: v.zoom,
          maxZoom: MAX_ZOOM,
          interactive,
          cooperativeGestures: pageScroll,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
          renderWorldCopies: false,
          attributionControl: false,
          trackResize: false,
          locale: {
            "Map.Title": "Podkład mapy",
            "CooperativeGesturesHandler.WindowsHelpText": "Przytrzymaj Ctrl i przewijaj, żeby przybliżyć mapę",
            "CooperativeGesturesHandler.MacHelpText": "Przytrzymaj ⌘ i przewijaj, żeby przybliżyć mapę",
            "CooperativeGesturesHandler.MobileHelpText": "Przesuwaj mapę dwoma palcami",
          },
        });
        m = nowa;
        mapa.current = nowa;
        nowa.keyboard.disableRotation();
        nowa.touchZoomRotate.disableRotation();
        // Brak kafelka to nie błąd ekranu
        nowa.on("error", () => {});
        let ostatni = "";
        nowa.on("render", () => {
          const c = nowa.getCenter();
          const teraz = { lat: c.lat, lon: c.lng, zoom: nowa.getZoom() };
          const klucz = JSON.stringify(teraz);
          if (koniec || klucz === ostatni) return;
          ostatni = klucz;
          // W tej samej klatce co podkład, żeby znaczniki nie zostawały w tyle
          flushSync(() => setRuch({ view: teraz, kadr: null }));
        });
      })
      // Bez WebGL albo bez pliku biblioteki zostaje siatka, linie i znaczniki
      .catch(() => {});
    return () => {
      koniec = true;
      mapa.current = null;
      m?.remove();
      oddaj();
    };
  }, [gotowa, style, interactive, pageScroll]);

  const dojedz = useEffectEvent(() => mapa.current?.easeTo({ center: [cel.lon, cel.lat], zoom: cel.zoom, duration: 500 }));
  useEffect(() => {
    mapa.current?.resize();
  }, [wymiar]);
  useEffect(() => {
    dojedz();
  }, [kadr]);

  function przybliz(o: number) {
    const zoom = clampZoom(view.zoom + o);
    if (mapa.current) mapa.current.easeTo({ zoom, duration: 200 });
    else setRuch({ view: { ...view, zoom }, kadr });
  }
  function pokazCalosc() {
    if (mapa.current) mapa.current.easeTo({ center: [cel.lon, cel.lat], zoom: cel.zoom, duration: 500 });
    else setRuch(null);
  }

  const siatka = style === "outline" ? mapGrid(view, size) : null;
  const trasa = look === "route";
  return (
    <div
      ref={pudlo}
      role="group"
      aria-label={label}
      className={cn("relative isolate overflow-hidden select-none", style === "outline" ? "bg-[#f4f4f2]" : "bg-[#ebe8e1]", onClick && "cursor-crosshair", className)}
      onPointerDown={(e) => (nacisk.current = { x: e.clientX, y: e.clientY })}
      onClick={
        onClick &&
        ((e) => {
          const n = nacisk.current;
          // Koniec przeciągania mapy to nie wybór miejsca
          if ((n && Math.hypot(e.clientX - n.x, e.clientY - n.y) > 4) || (e.target as Element).closest("[data-nad-mapa]")) return;
          const r = e.currentTarget.getBoundingClientRect();
          onClick(unproject(view, size, { x: e.clientX - r.left, y: e.clientY - r.top }));
        })
      }
    >
      <div
        ref={podklad}
        className={cn("absolute inset-0 [&_.maplibregl-canvas]:absolute [&_.maplibregl-canvas]:inset-0 [&_.maplibregl-canvas]:outline-none", 
          interactive && "cursor-grab active:cursor-grabbing [&_.maplibregl-canvas:focus-visible]:shadow-[inset_0_0_0_2px_#3f7350]",
          interactive && !pageScroll && "[&_.maplibregl-canvas]:touch-none",
          onClick && "cursor-crosshair",
          // Podpowiedź „Przytrzymaj Ctrl…” (style jak w arkuszu MapLibre, którego nie wczytujemy)
          "[&_.maplibregl-cooperative-gesture-screen]:pointer-events-none [&_.maplibregl-cooperative-gesture-screen]:absolute [&_.maplibregl-cooperative-gesture-screen]:inset-0 [&_.maplibregl-cooperative-gesture-screen]:grid [&_.maplibregl-cooperative-gesture-screen]:place-items-center [&_.maplibregl-cooperative-gesture-screen]:bg-black/40 [&_.maplibregl-cooperative-gesture-screen]:text-[15px] [&_.maplibregl-cooperative-gesture-screen]:font-medium [&_.maplibregl-cooperative-gesture-screen]:text-white [&_.maplibregl-cooperative-gesture-screen]:opacity-0 [&_.maplibregl-cooperative-gesture-screen]:transition-opacity [&_.maplibregl-cooperative-gesture-screen]:delay-700 [&_.maplibregl-cooperative-gesture-screen]:duration-500 [&_.maplibregl-mobile-message]:hidden [&_.maplibregl-show]:opacity-100! [&_.maplibregl-show]:delay-0! [&_.maplibregl-show]:duration-75!",
        )}
      />
      {gotowa && (
        <Widok value={{ view, size }}>
          <svg aria-hidden="true" width={size.w} height={size.h} className="pointer-events-none absolute inset-0">
            {siatka && (
              <g stroke="#18181b" strokeOpacity=".06">
                <path d={[...siatka.lon.map((l) => `M${l.px.toFixed(1)} 0V${size.h}`), ...siatka.lat.map((l) => `M0 ${l.px.toFixed(1)}H${size.w}`)].join("")} />
              </g>
            )}
            {siatka && !trasa && (
              <g fontSize="9" fill="#8a8a86" className="font-mono">
                {siatka.lat.map((l) => l.px > 30 && l.px < size.h - 24 && (
                  <text key={l.at} x={size.w - 6} y={l.px - 4} textAnchor="end">{l.label}</text>
                ))}
                {siatka.lon.filter((_, i) => i % 2 === 0).map((l) => l.px > 150 && l.px < size.w - 280 && (
                  <text key={l.at} x={l.px + 4} y={size.h - 6}>{l.label}</text>
                ))}
              </g>
            )}
            {lines.map((l) => {
              const d = `M${l.coords.map(([lon, lat]) => project(view, size, { lat, lon })).map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("L")}`;
              return (
                <g key={l.id} fill="none" strokeLinejoin="round" className="transition-opacity duration-200" opacity={l.dim ? 0.3 : 1}>
                  {trasa && <path d={d} stroke="#fff" strokeWidth={7} strokeLinecap="round" />}
                  <path d={d} stroke={l.color} strokeWidth={trasa ? 3 : 1.75} strokeLinecap={trasa && !l.dotted ? "butt" : "round"} strokeDasharray={l.dotted ? "0.1 6" : l.dashed ? (trasa ? "7 5" : "5 5") : undefined} />
                </g>
              );
            })}
          </svg>
          {(style === "outline" || pageScroll) && <Podzialka view={view} trasa={trasa} />}
          <div className="pointer-events-none absolute inset-0">{children}</div>
        </Widok>
      )}
      {interactive && (
        <span data-nad-mapa="" className="absolute top-2.5 right-2.5 z-10 flex flex-col overflow-hidden rounded-[6px] border border-black/10 bg-white shadow-[0_1px_2px_rgba(0,0,0,.1)]">
          {([["Przybliż", "+", 1], ["Oddal", "−", -1]] as const).map(([nazwa, znak, o]) => (
            <button
              key={nazwa}
              type="button"
              aria-label={nazwa}
              className="size-[30px] cursor-pointer border-0 border-black/[.07] bg-white text-[17px] leading-none text-[#18181b] outline-none not-first:border-t hover:bg-[#f4f4f5] focus-visible:shadow-focus-inset"
              onClick={() => przybliz(o)}
            >
              {znak}
            </button>
          ))}
          {pageScroll && (
            <button
              type="button"
              aria-label="Pokaż całość"
              title="Pokaż całość"
              className="grid size-[30px] cursor-pointer place-items-center border-0 border-t border-black/[.07] bg-white text-[#18181b] outline-none hover:bg-[#f4f4f5] focus-visible:shadow-focus-inset"
              onClick={pokazCalosc}
            >
              <Maximize2 aria-hidden="true" className="size-3.5" />
            </button>
          )}
        </span>
      )}
      {/* Pełny podpis to warunek OpenFreeMap; na wąskiej mapie mniejszy, ale w całości */}
      <span data-nad-mapa="" className={cn("absolute right-0 bottom-0 z-10 flex gap-[.5ch] bg-white/80 px-1.5 py-px leading-4 whitespace-nowrap text-[#71717a]", size.w < 480 ? "text-[8.5px]" : "text-[10px]")}>
        {PODPIS.map(([nazwa, href]) => (
          <a key={href} href={href} target="_blank" rel="noreferrer" className="text-inherit no-underline outline-none hover:underline focus-visible:shadow-focus-inset">
            {nazwa}
          </a>
        ))}
      </span>
    </div>
  );
}

// Podziałka, a na mapie wyjazdów też strzałka N, w układzie z makiety
function Podzialka({ view, trasa }: { view: MapView; trasa: boolean }) {
  const { km, px } = mapScale(view);
  const odleglosc = `${String(km).replace(".", ",").replace(/\B(?=(\d{3})+$)/g, " ")} km`;
  return trasa ? (
    <div aria-hidden="true" className="pointer-events-none absolute bottom-3.5 left-4 flex flex-col gap-1 font-mono text-[10.5px] leading-5 text-[#52525b]">
      <i className="block h-1.5 border-[1.5px] border-t-0 border-[#52525b]" style={{ width: px }} />
      {odleglosc}
    </div>
  ) : (
    <>
      <svg aria-hidden="true" width="22" height="28" viewBox="-11 -13 22 28" className="pointer-events-none absolute top-[11px] left-[11px] font-mono">
        <rect x="-10" y="-12" width="20" height="26" rx="4" fill="#fff" stroke="#cfd3d8" />
        <path d="M0 -7L4 4L0 1.5L-4 4Z" fill="#18181b" />
        <text y="12" fontSize="8" textAnchor="middle" fill="#52525b">N</text>
      </svg>
      <div aria-hidden="true" className="pointer-events-none absolute bottom-[23px] left-4 font-mono text-[9px] leading-3 text-[#52525b]" style={{ width: px }}>
        <span className="flex justify-between">
          <span>0</span>
          <span>{odleglosc}</span>
        </span>
        <i className="block h-1.5 border-[1.25px] border-t-0 border-[#52525b]" />
      </div>
    </>
  );
}

// Dowolny element postawiony w punkcie mapy. Znacznik nie tworzy własnej warstwy, więc z-index dziecka działa między znacznikami.
export function MapMarker({
  at,
  anchor = "center",
  draggable = false,
  onDragEnd,
  children,
}: {
  at: LatLon;
  // Która część dziecka wskazuje punkt: środek albo dół (pinezka)
  anchor?: "center" | "bottom";
  draggable?: boolean;
  onDragEnd?: (p: LatLon) => void;
  children: ReactNode;
}) {
  const widok = useContext(Widok);
  const [ciagne, setCiagne] = useState<{ odX: number; odY: number; x: number; y: number } | null>(null);
  if (!widok) return null;
  const p = project(widok.view, widok.size, at);
  const [x, y] = [p.x + (ciagne ? ciagne.x - ciagne.odX : 0), p.y + (ciagne ? ciagne.y - ciagne.odY : 0)];

  const przeciaganie = draggable && {
    onPointerDown: (e: ZdarzenieWskaznika<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setCiagne({ odX: e.clientX, odY: e.clientY, x: e.clientX, y: e.clientY });
    },
    onPointerMove: (e: ZdarzenieWskaznika<HTMLDivElement>) => ciagne && setCiagne({ ...ciagne, x: e.clientX, y: e.clientY }),
    onPointerUp: () => {
      setCiagne(null);
      if (ciagne && Math.hypot(ciagne.x - ciagne.odX, ciagne.y - ciagne.odY) > 2) onDragEnd?.(unproject(widok.view, widok.size, { x, y }));
    },
    onPointerCancel: () => setCiagne(null),
  };
  return (
    <div
      data-nad-mapa=""
      className={cn("pointer-events-auto absolute flex size-0 justify-center *:flex-none", anchor === "bottom" ? "items-end" : "items-center", draggable && "cursor-grab touch-none active:cursor-grabbing")}
      style={{ left: x.toFixed(1) + "px", top: y.toFixed(1) + "px" }}
      {...przeciaganie}
    >
      {children}
    </div>
  );
}
