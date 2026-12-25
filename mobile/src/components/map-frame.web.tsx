import { useEffect, useRef } from "react";

import { MAP_PATH } from "@/features/phone/map-scene";

import { ORIGIN } from "~/api/call";

import type { MapFrameProps } from "./map-frame";

// The browser preview for development. Phones use map-frame.tsx.
export function MapFrame({ text, onMessage }: MapFrameProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const send = () => frame.current?.contentWindow?.postMessage(text, "*");
    const hear = ({ data, source }: MessageEvent) => {
      if (source !== frame.current?.contentWindow || typeof data !== "string") return;
      if (data === '{"type":"ready"}') send();
      onMessage(data);
    };
    window.addEventListener("message", hear);
    send();
    return () => window.removeEventListener("message", hear);
  }, [text, onMessage]);
  return <iframe ref={frame} src={`${ORIGIN}${MAP_PATH}`} style={{ border: 0, width: "100%", height: "100%" }} />;
}
