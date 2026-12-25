import { useEffect, useImperativeHandle, useRef } from "react";

import { ORIGIN } from "~/api/call";

import type { PageFrameProps } from "./page-frame";

// The browser preview for development. Phones use page-frame.tsx.
export function PageFrame({ ref, path, onMessage }: PageFrameProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  useImperativeHandle(ref, () => ({ send: (text) => frame.current?.contentWindow?.postMessage(text, "*"), focus: () => frame.current?.focus() }));
  const latest = useRef(onMessage);
  useEffect(() => {
    latest.current = onMessage;
  });
  useEffect(() => {
    const hear = ({ data, source }: MessageEvent) => {
      if (source === frame.current?.contentWindow && typeof data === "string") latest.current(data);
    };
    window.addEventListener("message", hear);
    return () => window.removeEventListener("message", hear);
  }, []);
  return <iframe ref={frame} src={`${ORIGIN}${path}`} style={{ border: 0, width: "100%", height: "100%" }} />;
}
