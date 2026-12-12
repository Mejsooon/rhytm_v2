"use client";

import { Toaster as Sonner, type ToasterProps } from "sonner";

// Tylko jasny motyw — bez next-themes. Na dole pośrodku; odstęp od dołu z --toast-bottom
// (globals.css), 24 px. Ten sam odstęp w obu trybach sonnera (jego próg „mobile” to 600 px).
function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="light"
      position="bottom-center"
      offset={{ bottom: "var(--toast-bottom)" }}
      mobileOffset={{ bottom: "var(--toast-bottom)" }}
      className="toaster group"
      toastOptions={{
        // 6 s: tyle czasu na „Cofnij” / „Ponów” (domyślne 4 s sonnera to za mało)
        duration: 6000,
        classNames: {
          // .toast z coss.css; wersje z „!” przebijają własne style sonnera
          toast:
            // pointer-events: otwarte okno wyłącza je na całej stronie, a „Cofnij” ma działać i wtedy
            "pointer-events-auto items-center! gap-3! rounded-[8px]! border-0! py-2.5! pr-2.5! pl-4! text-[13.5px]! shadow-[0_10px_15px_-3px_rgba(0,0,0,.2)]!",
          // Akcja („Cofnij”, „Ponów”) na jasnym tle przycisku, jak .tb w CMFeedback
          actionButton: "h-7! rounded-[6px]! bg-white/[.14]! px-2.5! text-[13px]! font-medium! text-white! hover:bg-white/[.24]!",
          cancelButton: "h-7! rounded-[6px]! bg-white/[.14]! px-2.5! text-[13px]! font-medium! text-white! hover:bg-white/[.24]!",
        },
      }}
      style={
        {
          "--normal-bg": "#18181b",
          "--normal-text": "#fff",
          "--normal-border": "#18181b",
          "--border-radius": "8px",
        } as React.CSSProperties
      }
      {...props}
    />
  );
}

export { Toaster };
