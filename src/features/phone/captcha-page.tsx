"use client";

import { Turnstile } from "@marsidev/react-turnstile";

import { TEST_SITE_KEY } from "@/components/auth/turnstile-widget";
import type { CaptchaMessage } from "./contract";

declare global {
  interface Window {
    // Added by the web view of the phone app
    ReactNativeWebView?: { postMessage(message: string): void };
  }
}

const tell = (message: CaptchaMessage) => window.ReactNativeWebView?.postMessage(JSON.stringify(message));

// Turnstile does not work in a native app. The phone opens this page in a web view and shows it only when Cloudflare
// asks something.
export function CaptchaPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-[#fafaf9]">
      <div className="w-full max-w-[362px]">
        <Turnstile
          siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? TEST_SITE_KEY}
          onSuccess={(token) => tell({ type: "token", token })}
          onError={() => tell({ type: "error" })}
          onBeforeInteractive={() => tell({ type: "question" })}
          options={{ appearance: "interaction-only", size: "flexible", theme: "light", language: "pl" }}
        />
      </div>
    </main>
  );
}
