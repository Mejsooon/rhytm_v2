"use client";

import { useEffect, useState } from "react";

import { removePushDevice, savePushDevice } from "./push-actions";

export type PushStatus =
  | "loading"
  | "unconfigured"
  | "unsupported"
  | "ios-install"
  | "blocked"
  | "off"
  | "on";

export function usePushDevice(): {
  status: PushStatus;
  endpoint: string | null;
  error: string | null;
  busy: boolean;
  enable: () => Promise<void>;
  disable: () => Promise<void>;
} {
  const [status, setStatus] = useState<PushStatus>("loading");
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Ignores the result after unmount and after the double effect in development
    let cancelled = false;

    async function detect() {
      // The order of checks is the order of messages: server configuration first, then the browser
      let result: PushStatus;
      let current: string | null = null;
      let message: string | null = null;

      const ua = navigator.userAgent;
      // iPadOS 13+ reports itself as a Mac; the touch screen gives it away
      const ios =
        /iPhone|iPad|iPod/.test(ua) ||
        (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
      const standalone =
        window.matchMedia?.("(display-mode: standalone)").matches === true ||
        (navigator as Navigator & { standalone?: boolean }).standalone ===
          true;

      if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) {
        result = "unconfigured";
      } else if (
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        typeof Notification === "undefined"
      ) {
        // An iPhone outside the home screen has no PushManager, so suggest installing instead of "unsupported"
        result = ios && !standalone ? "ios-install" : "unsupported";
      } else if (ios && !standalone) {
        result = "ios-install";
      } else if (Notification.permission === "denied") {
        result = "blocked";
      } else {
        try {
          const registration =
            await navigator.serviceWorker.getRegistration("/");
          const subscription = await registration?.pushManager.getSubscription();
          if (subscription) {
            const keys = subscription.toJSON().keys ?? {};
            const saved = await savePushDevice({
              endpoint: subscription.endpoint,
              p256dh: keys.p256dh ?? "",
              auth: keys.auth ?? "",
            });
            if (!saved.ok) message = saved.message;
            result = "on";
            current = subscription.endpoint;
          } else {
            result = "off";
          }
        } catch {
          // E.g. the browser blocks service workers in private mode: show the switch instead of loading forever
          result = "off";
        }
      }

      if (cancelled) return;
      setStatus(result);
      setEndpoint(current);
      setError(message);
    }

    detect();
    return () => {
      cancelled = true;
    };
  }, []);

  async function enable() {
    setBusy(true);
    setError(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "blocked" : "off");
        return;
      }

      const registration = await navigator.serviceWorker.register("/sw.js", {
        scope: "/",
        updateViaCache: "none",
      });
      await navigator.serviceWorker.ready;

      const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
      const base64 = (key + "=".repeat((4 - (key.length % 4)) % 4))
        .replace(/-/g, "+")
        .replace(/_/g, "/");
      const raw = window.atob(base64);
      const applicationServerKey = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++)
        applicationServerKey[i] = raw.charCodeAt(i);

      let subscription: PushSubscription;
      try {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        });
      } catch (e) {
        // After a VAPID key rotation the browser still holds a subscription with the old key: drop it and retry once
        if ((e as { name?: unknown } | null)?.name !== "InvalidStateError") throw e;
        const stale = await registration.pushManager.getSubscription();
        if (stale) await stale.unsubscribe().catch(() => false);
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        });
      }
      const keys = subscription.toJSON().keys ?? {};
      const saved = await savePushDevice({
        endpoint: subscription.endpoint,
        p256dh: keys.p256dh ?? "",
        auth: keys.auth ?? "",
      });
      if (!saved.ok) {
        // Without the server copy the subscription would be dead
        await subscription.unsubscribe().catch(() => false);
        setError(saved.message);
        setStatus("off");
        return;
      }
      setEndpoint(subscription.endpoint);
      setStatus("on");
    } catch {
      setError("Nie udało się włączyć powiadomień.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setError(null);
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      const toRemove = subscription?.endpoint ?? endpoint;
      if (toRemove) {
        const result = await removePushDevice(toRemove);
        if (!result.ok) {
          setError("Nie udało się wyłączyć powiadomień.");
          return;
        }
      }
      // The server no longer has the device, so a failed unsubscribe() is not an error for the user
      if (subscription) await subscription.unsubscribe().catch(() => false);
      setEndpoint(null);
      setStatus("off");
    } catch {
      setError("Nie udało się wyłączyć powiadomień.");
    } finally {
      setBusy(false);
    }
  }

  return { status, endpoint, error, busy, enable, disable };
}
