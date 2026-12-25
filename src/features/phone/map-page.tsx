"use client";

import { useEffect, useState } from "react";
import { BedDouble } from "lucide-react";

import { BaseMap, MapMarker, useMapSize, useMapView } from "@/features/travel/base-map";
import { boundsOf, project, spreadMarks, unproject } from "@/features/travel/map-math";
import { cn } from "@/lib/utils";
import type { MapMessage, MapScene, SceneMark } from "./map-scene";
import { tellPhone } from "./tell-phone";

const tell = (message: MapMessage) => tellPhone(message);

function sceneOf(data: unknown): MapScene | null {
  if (typeof data !== "string") return null;
  try {
    const scene = JSON.parse(data) as Partial<MapScene> | null;
    return scene?.type === "map" ? (scene as MapScene) : null;
  } catch {
    return null;
  }
}

// MapLibre does not work in a native app without its own build. The phone opens this page in a web view and says what
// to draw; the page asks for nothing but map tiles.
export function MapPage() {
  const [scene, setScene] = useState<MapScene | null>(null);
  useEffect(() => {
    const hear = ({ data }: MessageEvent) => {
      const next = sceneOf(data);
      if (next) setScene(next);
    };
    window.addEventListener("message", hear);
    tell({ type: "ready" });
    return () => window.removeEventListener("message", hear);
  }, []);
  const bounds = scene && boundsOf(scene.fit);
  if (!scene || !bounds) return null;
  const { look, use, label, padding, lines, marks } = scene;
  return (
    <main className={cn("fixed inset-0 overflow-hidden [-webkit-tap-highlight-color:transparent]", use === "route" && "touch-none")}>
      <BaseMap isPhone style={look === "trips" ? "outline" : "streets"} look={look === "trips" ? "overview" : "route"} interactive={use === "route"} bounds={bounds} padding={padding} lines={lines} label={label} onClick={use === "pick" ? (at) => tell({ type: "pick", at }) : undefined} className="size-full">
        <Marks marks={marks} canTap={use === "route"} />
      </BaseMap>
    </main>
  );
}

// Wide enough for the number circles
const GAP = 32;
function Marks({ marks, canTap }: { marks: SceneMark[]; canTap: boolean }) {
  const size = useMapSize();
  const view = useMapView();
  if (!view) return null;
  const spots = marks.map(({ at }) => project(view, size, at));
  const isPlaces = marks.every(({ kind }) => kind === "place");
  return (isPlaces ? spreadMarks(spots, GAP) : spots).map((spot, i) => {
    const mark = marks[i];
    return (
      <MapMarker key={mark.id} at={unproject(view, size, spot)}>
        {mark.kind === "place" ? <PlaceMark mark={mark} canTap={canTap} /> : <NameMark mark={mark} isLeft={spot.x > size.w * 0.68} />}
      </MapMarker>
    );
  });
}

function PlaceMark({ mark: { id, text, label, color, isOn }, canTap }: { mark: SceneMark; canTap: boolean }) {
  const circle = (
    <span className={cn("grid size-7 place-items-center rounded-full text-sm leading-none font-bold text-white tabular-nums shadow-[0_0_0_2.5px_#fff,0_2px_6px_rgba(24,24,27,.3)] transition-transform", isOn && "scale-125")} style={{ background: color }}>
      {id === "bed" ? <BedDouble aria-hidden="true" className="size-[15px]" strokeWidth={2.25} /> : text}
    </span>
  );
  if (!canTap) return <span className="pointer-events-none">{circle}</span>;
  return (
    <button type="button" aria-label={label} aria-pressed={isOn ?? false} onClick={() => tell({ type: "mark", id })} className={cn("relative grid size-11 place-items-center border-0 bg-transparent p-0 outline-none focus-visible:shadow-focus-inset", isOn && "z-[3]")}>
      {circle}
    </button>
  );
}

const NameMark = ({ mark: { kind, text, color, isFaded }, isLeft }: { mark: SceneMark; isLeft: boolean }) => (
  <span className="pointer-events-none relative">
    <i className={cn("block rounded-full border-white shadow-[0_1px_3px_rgba(24,24,27,.3)]", kind === "home" ? "size-2.5 border-2" : "size-3.5 border-[2.5px]", isFaded && "opacity-60")} style={{ background: color }} />
    {text && <b className={cn("absolute top-1/2 -translate-y-1/2 text-sm leading-[22px] font-semibold whitespace-nowrap text-[#18181b] [text-shadow:0_0_3px_#fff,0_0_3px_#fff,0_0_6px_#fff]", isLeft ? "right-[calc(100%+5px)]" : "left-[calc(100%+5px)]")}>{text}</b>}
  </span>
);
