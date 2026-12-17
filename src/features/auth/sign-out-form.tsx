"use client";

import * as React from "react";

import { signOut } from "./actions";

// The sign-out form: first unsubscribes this browser from push notifications and passes the endpoint to the signOut
// action, which removes its row. Every error is skipped: signing out always goes on (after at most 2 s of waiting for
// the service worker).
export function SignOutForm({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <form
      className={className}
      action={async (formData: FormData) => {
        try {
          const subscription = await Promise.race([
            (async () => {
              if (typeof navigator === "undefined" || !("serviceWorker" in navigator))
                return null;
              const registration = await navigator.serviceWorker.getRegistration("/");
              return (await registration?.pushManager?.getSubscription()) ?? null;
            })(),
            new Promise<null>((r) => setTimeout(() => r(null), 2000)),
          ]);
          if (subscription) {
            formData.set("push_endpoint", subscription.endpoint);
            await subscription.unsubscribe().catch(() => false);
          }
        } catch {
          // no service worker or the browser refused: sign out without unsubscribing
        }
        await signOut(formData);
      }}
    >
      {children}
    </form>
  );
}
