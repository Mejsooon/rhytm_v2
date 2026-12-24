import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";

import type { PhoneSettings } from "@/features/phone/contract";

import { pushPermission, usePhoneToken } from "~/push/register";

type Device = NonNullable<PhoneSettings["notifications"]["devices"]>[number];

// Whether notifications come to this phone: the system has to allow them and the account must not have them off here
export function useThisPhone(devices: Device[] | null, refresh: () => Promise<void>): { status: "on" | "off" | "blocked" | "unknown"; device: Device | null; check: () => Promise<void> } {
  const [permission, setPermission] = useState<Awaited<ReturnType<typeof pushPermission>> | null>(null);
  const token = usePhoneToken();
  const device = devices?.find(({ endpoint }) => endpoint === token) ?? null;
  // Saved just now, so the loaded list may not have it yet
  const isMissing = token !== null && devices !== null && !device;
  useEffect(() => {
    if (isMissing) void refresh();
  }, [isMissing, refresh]);
  const check = useCallback(async () => setPermission(await pushPermission()), []);
  // Also after coming back from the settings of the phone
  useFocusEffect(
    useCallback(() => {
      void check();
      const app = AppState.addEventListener("change", (state) => void (state === "active" && check()));
      return () => app.remove();
    }, [check]),
  );
  const status = permission === null ? "unknown" : permission !== "allowed" ? permission : device?.enabled ? "on" : "off";
  return { status, device, check };
}
