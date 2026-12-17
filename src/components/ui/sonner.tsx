"use client";

import { Toaster as Sonner, type ToasterProps } from "sonner";

// Light theme only, without next-themes. The same offset in both sonner modes (its "mobile" breakpoint is 600 px).
function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="light"
      position="bottom-center"
      offset={{ bottom: "var(--toast-bottom)" }}
      mobileOffset={{ bottom: "var(--toast-bottom)" }}
      className="toaster group"
      toastOptions={{
        // 6 s to reach "Cofnij" / "Ponów"; the default 4 s is too short
        duration: 6000,
        classNames: {
          // Versions with "!" override sonner's own styles
          toast:
            // pointer-events: an open dialog turns them off for the whole page, and "Cofnij" must still work
            "pointer-events-auto items-center! gap-3! rounded-[8px]! border-0! py-2.5! pr-2.5! pl-4! text-[13.5px]! shadow-[0_10px_15px_-3px_rgba(0,0,0,.2)]!",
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
