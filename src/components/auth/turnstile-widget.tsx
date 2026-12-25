"use client";

import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { Check } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

// Cloudflare test key that always passes, for setups without .env.local
export const TEST_SITE_KEY = "1x00000000000000000000AA";

const STATUS_TEXT = {
  running: "Weryfikacja w toku",
  done: "Weryfikacja zakończona",
  question: "Potwierdź, że nie jesteś botem",
  error: "Weryfikacja nie wyszła, odśwież stronę",
} as const;

// When Cloudflare does not answer, the form must not stay blocked
const BUSY_MAX_MS = 5000;

// The widget adds a hidden cf-turnstile-response field with the token to the form. A token works once, so a change of
// `resetKey` (such as a new action result) asks for a new one. The widget stays invisible until Cloudflare needs an
// interaction; `status` adds a line with its state. `onBusyChange` says when a form should wait for the token.
export function TurnstileWidget({
  resetKey,
  className,
  status = false,
  onBusyChange,
}: {
  resetKey?: unknown;
  className?: string;
  status?: boolean;
  onBusyChange?: (busy: boolean) => void;
}) {
  const ref = useRef<TurnstileInstance>(null);
  const firstRender = useRef(true);
  const [state, setState] = useState<keyof typeof STATUS_TEXT>("running");

  // A layout effect, so a new result is never painted next to the finished status of the used token
  useLayoutEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    // The new token arrives only after another verification
    ref.current?.reset();
    setState("running");
  }, [resetKey]);

  useLayoutEffect(() => {
    const busy = state === "running";
    onBusyChange?.(busy);
    if (!busy) return;
    const t = setTimeout(() => onBusyChange?.(false), BUSY_MAX_MS);
    return () => clearTimeout(t);
  }, [state, resetKey, onBusyChange]);

  return (
    <div className={className}>
      <Turnstile
        ref={ref}
        siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? TEST_SITE_KEY}
        onSuccess={() => setState("done")}
        onExpire={() => setState("running")}
        onError={() => setState("error")}
        onBeforeInteractive={() => setState("question")}
        options={{
          appearance: "interaction-only",
          size: "flexible",
          theme: "light",
          language: "pl",
        }}
      />
      {status && (
        <div role="status" className="kk-12 flex h-8 items-center gap-2 border-y border-black/[.07] px-0.5 tracking-[.06em] text-[#52525b]">
          <span aria-hidden="true" className={cn("grid size-3.5 place-items-center rounded-[3px]", state === "done" ? "bg-[#3f7350] text-white" : "border border-[#8a8a86] text-transparent")}>
            <Check className="size-2.5" strokeWidth={3} />
          </span>
          {STATUS_TEXT[state]}
          <span className="ml-auto text-muted-foreground">Turnstile</span>
        </div>
      )}
    </div>
  );
}
