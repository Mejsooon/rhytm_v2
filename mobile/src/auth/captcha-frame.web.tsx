import { useEffect } from "react";

// The browser preview for development, where screenshots replace the page. Phones use captcha-frame.tsx.
export function CaptchaFrame({ uri, onMessage }: { uri: string; onMessage: (text: string) => void; onFail: () => void }) {
  useEffect(() => {
    const hear = (event: MessageEvent) => {
      if (typeof event.data === "string") onMessage(event.data);
    };
    window.addEventListener("message", hear);
    return () => window.removeEventListener("message", hear);
  }, [onMessage]);
  return <iframe src={uri} style={{ border: 0, width: "100%", height: "100%" }} />;
}
