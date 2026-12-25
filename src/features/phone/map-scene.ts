import type { MapLine, MapPadding } from "@/features/travel/map-math";
import type { LatLon } from "@/features/travel/model";

// The public page with the map
export const MAP_PATH = "/telefon/mapa";
export type SceneMark = {
  id: string;
  at: LatLon;
  color: string;
  // home: where trips start; trip: a dot with a name; place: a number, or a bed without one
  kind: "home" | "trip" | "place";
  text: string;
  label: string;
  isOn?: boolean;
  isFaded?: boolean;
};
// What the app draws on the page with the map. It goes in a message, so no place gets into an address.
export type MapScene = {
  type: "map";
  look: "trips" | "route";
  label: string;
  // The view holds all of them
  fit: LatLon[];
  padding: MapPadding;
  lines: MapLine[];
  marks: SceneMark[];
  // still: a picture; route: moves, and its marks can be tapped; pick: moves, and a tap chooses a place
  use: "still" | "route" | "pick";
};
// What the page tells the app
export type MapMessage = { type: "ready" } | { type: "mark"; id: string } | { type: "pick"; at: LatLon };
