import { useEffect, useRef } from "react";
import { Linking } from "react-native";

import { MAP_PATH } from "@/features/phone/map-scene";

import { PageFrame, type PageFrameHandle } from "./page-frame";

// `text`: the scene; `onMessage`: what the page says, "ready" included
export type MapFrameProps = { text: string; onMessage: (text: string) => void; onFail: () => void };

// Who the map comes from; they open in the browser
const SOURCES = ["https://openfreemap.org/", "https://www.openmaptiles.org/", "https://www.openstreetmap.org/copyright"];

export function MapFrame({ text, onMessage, onFail }: MapFrameProps) {
  const page = useRef<PageFrameHandle>(null);
  const isReady = useRef(false);
  useEffect(() => {
    if (isReady.current) page.current?.send(text);
  }, [text]);
  return (
    <PageFrame
      ref={page}
      path={MAP_PATH}
      onMessage={(message) => {
        // Also after the page was loaded again
        if (message === '{"type":"ready"}') {
          isReady.current = true;
          page.current?.send(text);
        }
        onMessage(message);
      }}
      onFail={onFail}
      onLink={(url) => {
        if (SOURCES.some((source) => source === url || source === `${url}/`)) void Linking.openURL(url);
      }}
    />
  );
}
