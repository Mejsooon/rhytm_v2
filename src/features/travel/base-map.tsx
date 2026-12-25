"use client";

// MapLibre (OpenStreetMap through OpenFreeMap) draws only the base layer; the grid, lines and markers are ours. They
// use the same projection, so without WebGL, without a network and in tests they stay in place.
import { createContext, useContext, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Maximize, Maximize2, Minus, Plus, type LucideIcon } from "lucide-react";
import type { Map as MapLibreMap } from "maplibre-gl";

import { cn } from "@/lib/utils";
import { clampZoom, fitView, mapGrid, mapScale, MAX_ZOOM, project, unproject, type MapBounds, type MapLine, type MapPadding, type MapSize, type MapView } from "./map-math";
import { MAP_STYLES } from "./map-styles";
import type { LatLon } from "./model";

export type { MapBounds, MapLine };

const ATTRIBUTION = [
  ["OpenFreeMap", "https://openfreemap.org"],
  ["© OpenMapTiles", "https://www.openmaptiles.org/"],
  ["© OpenStreetMap", "https://www.openstreetmap.org/copyright"],
] as const;

const ViewContext = createContext<{ view: MapView; size: MapSize } | null>(null);
// Until the browser knows the size (jsdom)
const FALLBACK_SIZE: MapSize = { w: 600, h: 400 };
export const useMapSize = (): MapSize => useContext(ViewContext)?.size ?? FALLBACK_SIZE;
// null outside the map
export const useMapView = (): MapView | null => useContext(ViewContext)?.view ?? null;

export function BaseMap({
  style,
  bounds,
  padding = 24,
  interactive = false,
  pageScroll = false,
  look = "route",
  isPhone = false,
  lines = [],
  onClick,
  className,
  label,
  children,
}: {
  // outline: land, water and a grid without names; streets: streets and names
  style: "outline" | "streets";
  // A change moves the view smoothly
  bounds: MapBounds;
  padding?: number | MapPadding;
  interactive?: boolean;
  // A map on a scrolled page: the wheel zooms only with Ctrl, and the buttons include a return to the whole area
  pageScroll?: boolean;
  // The look of lines, the scale bar and the north arrow on the outline: the trips map or the route map
  look?: "overview" | "route";
  // Drawn for the phone app: big round buttons, no grid and no scale
  isPhone?: boolean;
  lines?: MapLine[];
  // A click outside the markers
  onClick?: (p: LatLon) => void;
  className?: string;
  label: string;
  children?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const baseLayer = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const press = useRef<{ x: number; y: number } | null>(null);

  // "width×height"; empty on the server and before the first measurement
  const dimensions = useSyncExternalStore(
    (onChange) => {
      const observer = new ResizeObserver(onChange);
      if (box.current) observer.observe(box.current);
      return () => observer.disconnect();
    },
    () => (box.current ? `${box.current.clientWidth}x${box.current.clientHeight}` : ""),
    () => "",
  );
  const [w, h] = dimensions.split("x").map(Number);
  const size = w && h ? { w, h } : FALLBACK_SIZE;
  const target = fitView(bounds, size, padding);
  const frameKey = [target.lat, target.lon, target.zoom].map((n) => n.toFixed(6)).join();

  // The view from MapLibre (frameKey null) or from the buttons without a base layer (valid until it changes)
  const [moved, setMoved] = useState<{ view: MapView; frameKey: string | null } | null>(null);
  const view = moved && (moved.frameKey === null || moved.frameKey === frameKey) ? moved.view : target;

  const start = useEffectEvent(() => view);
  const releaseView = useEffectEvent(() => setMoved((r) => r && { ...r, frameKey }));
  const ready = dimensions !== "";

  // The base layer goes away with the screen, also when <Activity> only hides it
  useEffect(() => {
    if (!ready || !baseLayer.current || !("WebGL2RenderingContext" in window)) return;
    const container = baseLayer.current;
    let cancelled = false;
    let m: MapLibreMap | undefined;
    void import("maplibre-gl")
      .then((gl) => {
        if (cancelled) return;
        gl.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
        const v = start();
        const created = new gl.Map({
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
        m = created;
        map.current = created;
        created.keyboard.disableRotation();
        created.touchZoomRotate.disableRotation();
        // A missing tile is not an error of the screen
        created.on("error", () => {});
        let last = "";
        created.on("render", () => {
          const c = created.getCenter();
          const position = { lat: c.lat, lon: c.lng, zoom: created.getZoom() };
          const positionKey = JSON.stringify(position);
          if (cancelled || positionKey === last) return;
          last = positionKey;
          // In the same frame as the base layer, so markers do not lag behind
          flushSync(() => setMoved({ view: position, frameKey: null }));
        });
      })
      // Without WebGL or the library file the grid, lines and markers stay
      .catch(() => {});
    return () => {
      cancelled = true;
      map.current = null;
      m?.remove();
      releaseView();
    };
  }, [ready, style, interactive, pageScroll]);

  const easeToTarget = useEffectEvent(() => map.current?.easeTo({ center: [target.lon, target.lat], zoom: target.zoom, duration: 500 }));
  useEffect(() => {
    map.current?.resize();
  }, [dimensions]);
  useEffect(() => {
    easeToTarget();
  }, [frameKey]);

  function zoomBy(delta: number) {
    const zoom = clampZoom(view.zoom + delta);
    if (map.current) map.current.easeTo({ zoom, duration: 200 });
    else setMoved({ view: { ...view, zoom }, frameKey });
  }
  function showAll() {
    if (map.current) map.current.easeTo({ center: [target.lon, target.lat], zoom: target.zoom, duration: 500 });
    else setMoved(null);
  }

  const grid = style === "outline" && !isPhone ? mapGrid(view, size) : null;
  const isRoute = look === "route";
  return (
    <div
      ref={box}
      role="group"
      aria-label={label}
      className={cn("relative isolate overflow-hidden select-none", style === "outline" ? "bg-[#f4f4f2]" : "bg-[#ebe8e1]", onClick && "cursor-crosshair", className)}
      onPointerDown={(e) => (press.current = { x: e.clientX, y: e.clientY })}
      onClick={
        onClick &&
        ((e) => {
          const n = press.current;
          // The end of a map drag does not choose a place
          if ((n && Math.hypot(e.clientX - n.x, e.clientY - n.y) > 4) || (e.target as Element).closest("[data-map-overlay]")) return;
          const r = e.currentTarget.getBoundingClientRect();
          onClick(unproject(view, size, { x: e.clientX - r.left, y: e.clientY - r.top }));
        })
      }
    >
      <div
        ref={baseLayer}
        className={cn("absolute inset-0 [&_.maplibregl-canvas]:absolute [&_.maplibregl-canvas]:inset-0 [&_.maplibregl-canvas]:outline-none", 
          interactive && "cursor-grab active:cursor-grabbing [&_.maplibregl-canvas:focus-visible]:shadow-[inset_0_0_0_2px_#3f7350]",
          interactive && !pageScroll && "[&_.maplibregl-canvas]:touch-none",
          onClick && "cursor-crosshair",
          // The "Przytrzymaj Ctrl…" hint (styles from the MapLibre stylesheet, which we do not load)
          "[&_.maplibregl-cooperative-gesture-screen]:pointer-events-none [&_.maplibregl-cooperative-gesture-screen]:absolute [&_.maplibregl-cooperative-gesture-screen]:inset-0 [&_.maplibregl-cooperative-gesture-screen]:grid [&_.maplibregl-cooperative-gesture-screen]:place-items-center [&_.maplibregl-cooperative-gesture-screen]:bg-black/40 [&_.maplibregl-cooperative-gesture-screen]:text-[15px] [&_.maplibregl-cooperative-gesture-screen]:font-medium [&_.maplibregl-cooperative-gesture-screen]:text-white [&_.maplibregl-cooperative-gesture-screen]:opacity-0 [&_.maplibregl-cooperative-gesture-screen]:transition-opacity [&_.maplibregl-cooperative-gesture-screen]:delay-700 [&_.maplibregl-cooperative-gesture-screen]:duration-500 [&_.maplibregl-mobile-message]:hidden [&_.maplibregl-show]:opacity-100! [&_.maplibregl-show]:delay-0! [&_.maplibregl-show]:duration-75!",
        )}
      />
      {ready && (
        <ViewContext value={{ view, size }}>
          <svg aria-hidden="true" width={size.w} height={size.h} className="pointer-events-none absolute inset-0">
            {grid && (
              <g stroke="#18181b" strokeOpacity=".06">
                <path d={[...grid.lon.map((l) => `M${l.px.toFixed(1)} 0V${size.h}`), ...grid.lat.map((l) => `M0 ${l.px.toFixed(1)}H${size.w}`)].join("")} />
              </g>
            )}
            {grid && !isRoute && (
              <g fontSize="12" fill="#56616f" className="font-mono">
                {grid.lat.map((l) => l.px > 30 && l.px < size.h - 24 && (
                  <text key={l.at} x={size.w - 6} y={l.px - 4} textAnchor="end">{l.label}</text>
                ))}
                {grid.lon.filter((_, i) => i % 2 === 0).map((l) => l.px > 150 && l.px < size.w - 280 && (
                  <text key={l.at} x={l.px + 4} y={size.h - 6}>{l.label}</text>
                ))}
              </g>
            )}
            {lines.map((l) => {
              const d = `M${l.coords.map(([lon, lat]) => project(view, size, { lat, lon })).map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("L")}`;
              return (
                <g key={l.id} fill="none" strokeLinejoin="round" className="transition-opacity duration-200" opacity={l.dim ? (isPhone ? 0.45 : 0.3) : 1}>
                  {isRoute && <path d={d} stroke="#fff" strokeWidth={7} strokeLinecap="round" />}
                  <path d={d} stroke={l.color} strokeWidth={isRoute ? 3 : isPhone ? 2.5 : 1.75} strokeLinecap={isRoute && !l.dotted ? "butt" : "round"} strokeDasharray={l.dotted ? "0.1 6" : l.dashed ? (isRoute ? "7 5" : "5 5") : undefined} />
                </g>
              );
            })}
          </svg>
          {(style === "outline" || pageScroll) && !isPhone && <ScaleBar view={view} isRoute={isRoute} />}
          <div className="pointer-events-none absolute inset-0">{children}</div>
        </ViewContext>
      )}
      {isPhone && (interactive || onClick) && (
        <span data-map-overlay="" className="absolute top-2.5 right-2.5 z-10 grid gap-1.5">
          <PhoneButton label="Przybliż" Icon={Plus} onClick={() => zoomBy(1)} />
          <PhoneButton label="Oddal" Icon={Minus} onClick={() => zoomBy(-1)} />
          {interactive && !onClick && <PhoneButton label="Pokaż całość" Icon={Maximize} onClick={showAll} />}
        </span>
      )}
      {interactive && !isPhone && (
        <span data-map-overlay="" className="absolute top-2.5 right-2.5 z-10 flex flex-col overflow-hidden rounded-[6px] border border-black/10 bg-white shadow-[0_1px_2px_rgba(0,0,0,.1)]">
          {([["Przybliż", "+", 1], ["Oddal", "−", -1]] as const).map(([name, sign, delta]) => (
            <button
              key={name}
              type="button"
              aria-label={name}
              className="size-[30px] cursor-pointer border-0 border-black/[.07] bg-white text-[17px] leading-none text-[#18181b] outline-none not-first:border-t hover:bg-[#f4f4f5] focus-visible:shadow-focus-inset"
              onClick={() => zoomBy(delta)}
            >
              {sign}
            </button>
          ))}
          {pageScroll && (
            <button
              type="button"
              aria-label="Pokaż całość"
              title="Pokaż całość"
              className="grid size-[30px] cursor-pointer place-items-center border-0 border-t border-black/[.07] bg-white text-[#18181b] outline-none hover:bg-[#f4f4f5] focus-visible:shadow-focus-inset"
              onClick={showAll}
            >
              <Maximize2 aria-hidden="true" className="size-3.5" />
            </button>
          )}
        </span>
      )}
      {/* OpenFreeMap requires the full attribution */}
      <span data-map-overlay="" className={cn("absolute right-0 bottom-0 z-10 flex text-xs whitespace-nowrap", isPhone ? "left-0 justify-center gap-3 bg-white/86 leading-[22px] text-[#3f3f46]" : "gap-[.5ch] bg-white/80 px-1.5 py-px leading-4 text-muted-foreground")}>
        {ATTRIBUTION.map(([name, href]) => (
          <a key={href} href={href} target="_blank" rel="noreferrer" className="text-inherit no-underline outline-none hover:underline focus-visible:shadow-focus-inset">
            {name}
          </a>
        ))}
      </span>
    </div>
  );
}

const PhoneButton = ({ label, Icon, onClick }: { label: string; Icon: LucideIcon; onClick: () => void }) => (
  <button type="button" aria-label={label} onClick={onClick} className="grid size-11 place-items-center rounded-full border-0 bg-white text-[#18181b] shadow-[0_1px_5px_rgba(24,24,27,.22)] outline-none focus-visible:shadow-focus-inset active:bg-[#f4f4f5]">
    <Icon aria-hidden="true" className="size-[19px]" strokeWidth={2.25} />
  </button>
);

function ScaleBar({ view, isRoute }: { view: MapView; isRoute: boolean }) {
  const { km, px } = mapScale(view);
  const distance = `${String(km).replace(".", ",").replace(/\B(?=(\d{3})+$)/g, " ")} km`;
  return isRoute ? (
    <div aria-hidden="true" className="pointer-events-none absolute bottom-3.5 left-4 flex flex-col gap-1 font-mono text-xs leading-5 text-[#52525b]">
      <i className="block h-1.5 border-[1.5px] border-t-0 border-[#52525b]" style={{ width: px }} />
      {distance}
    </div>
  ) : (
    <>
      <svg aria-hidden="true" width="22" height="28" viewBox="-11 -13 22 28" className="pointer-events-none absolute top-[11px] left-[11px] font-mono">
        <rect x="-10" y="-12" width="20" height="26" rx="4" fill="#fff" stroke="#cfd3d8" />
        <path d="M0 -7L4 4L0 1.5L-4 4Z" fill="#18181b" />
        <text y="12" fontSize="8" textAnchor="middle" fill="#52525b">N</text>
      </svg>
      <div aria-hidden="true" className="pointer-events-none absolute bottom-[23px] left-4 font-mono text-xs leading-3 text-[#52525b]" style={{ width: px }}>
        <span className="flex justify-between">
          <span>0</span>
          <span>{distance}</span>
        </span>
        <i className="block h-1.5 border-[1.25px] border-t-0 border-[#52525b]" />
      </div>
    </>
  );
}

// A marker makes no stacking context, so the z-index of the child works between markers
export function MapMarker({
  at,
  anchor = "center",
  draggable = false,
  onDragEnd,
  children,
}: {
  at: LatLon;
  // Which part of the child points at the place: the centre or the bottom (a pin)
  anchor?: "center" | "bottom";
  draggable?: boolean;
  onDragEnd?: (p: LatLon) => void;
  children: ReactNode;
}) {
  const context = useContext(ViewContext);
  const [drag, setDrag] = useState<{ fromX: number; fromY: number; x: number; y: number } | null>(null);
  if (!context) return null;
  const p = project(context.view, context.size, at);
  const [x, y] = [p.x + (drag ? drag.x - drag.fromX : 0), p.y + (drag ? drag.y - drag.fromY : 0)];

  const dragHandlers = draggable && {
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setDrag({ fromX: e.clientX, fromY: e.clientY, x: e.clientX, y: e.clientY });
    },
    onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => drag && setDrag({ ...drag, x: e.clientX, y: e.clientY }),
    onPointerUp: () => {
      setDrag(null);
      if (drag && Math.hypot(drag.x - drag.fromX, drag.y - drag.fromY) > 2) onDragEnd?.(unproject(context.view, context.size, { x, y }));
    },
    onPointerCancel: () => setDrag(null),
  };
  return (
    <div
      data-map-overlay=""
      className={cn("pointer-events-auto absolute flex size-0 justify-center *:flex-none", anchor === "bottom" ? "items-end" : "items-center", draggable && "cursor-grab touch-none active:cursor-grabbing")}
      style={{ left: x.toFixed(1) + "px", top: y.toFixed(1) + "px" }}
      {...dragHandlers}
    >
      {children}
    </div>
  );
}
