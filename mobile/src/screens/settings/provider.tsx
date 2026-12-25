import { useRouter } from "expo-router";
import { createContext, useContext, useMemo } from "react";

import type { PhoneSettings } from "@/features/phone/contract";

import { Place } from "~/components/place";
import { BackPill } from "~/components/round-buttons";
import { Txt } from "~/components/text";
import { useScreen } from "~/data/screens";
import { useSend } from "~/data/use-send";
import { Failed } from "~/screens/habits/provider";
import { colors } from "~/theme";
import { useNow } from "~/utils/use-now";

import { withEdits } from "./model";
import { type SetEdit, useEdits } from "./use-edits";

type Value = { data: PhoneSettings; now: Date; set: SetEdit; send: ReturnType<typeof useSend>["send"]; refresh: () => Promise<void> };
const SettingsContext = createContext<Value | null>(null);
export function useSettings(): Value {
  const value = useContext(SettingsContext);
  if (!value) throw new Error("Outside of SettingsProvider");
  return value;
}

const LOST = "Nie wiadomo, czy się zapisało. Sprawdź, gdy wróci internet.";

// One copy of the settings for all their screens
export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const now = useNow();
  const { data: loaded, loadedAt, hasFailed, refresh } = useScreen("settings");
  const { edits, set } = useEdits(loadedAt, refresh);
  const { send } = useSend(refresh, LOST);
  const key = JSON.stringify(edits);
  const data = useMemo(() => loaded && withEdits(loaded, JSON.parse(key)), [loaded, key]);
  if (!data) {
    return (
      <Place title="Ustawienia" left={<BackPill label="Moduły" accessibilityLabel="Wróć: Moduły" onPress={() => router.dismissTo("/moduly")} />}>
        {hasFailed ? <Failed what="ustawień" onRetry={() => void refresh()} /> : <Txt color={colors.secondary}>Wczytuję ustawienia.</Txt>}
      </Place>
    );
  }
  return <SettingsContext value={{ data, now, set, send, refresh }}>{children}</SettingsContext>;
}

type PageProps = { title: string; shortTitle?: string; lead?: string; back?: keyof typeof PLACES; right?: React.ReactNode; children: React.ReactNode };
const PLACES = {
  settings: { label: "Ustawienia", path: "/moduly/ustawienia" },
  calendar: { label: "Kalendarz", path: "/moduly/ustawienia/kalendarz" },
  assistant: { label: "Asystent", path: "/moduly/ustawienia/asystent" },
  help: { label: "Pomoc", path: "/moduly/pomoc" },
  notifications: { label: "Powiadomienia", path: "/moduly/ustawienia/powiadomienia" },
} as const;

export function Page({ back = "settings", ...props }: PageProps) {
  const router = useRouter();
  const { label, path } = PLACES[back];
  return <Place {...props} left={<BackPill label={label} accessibilityLabel={`Wróć: ${label}`} onPress={() => router.dismissTo(path)} />} />;
}
