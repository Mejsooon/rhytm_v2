import * as Notifications from "expo-notifications";
import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { Platform } from "react-native";

import { CHANNEL } from "./respond";

export const REST_ID = "gym-rest";

let inFront = false;
export const isGymInFront = () => inFront;
export function useGymInFront() {
  useFocusEffect(
    useCallback(() => {
      inFront = true;
      return () => {
        inFront = false;
      };
    }, []),
  );
}

let last: Promise<unknown> = Promise.resolve();

// The end of a rest, also with the phone in a pocket. null: there is no rest any more.
// shortcut: Android may be late by a while in deep sleep; the exact time needs one more permission in app.json
export function setRestAlert(endsAt: number | null, body: string) {
  if (Platform.OS === "web") return;
  last = last
    .then(() => Notifications.cancelScheduledNotificationAsync(REST_ID))
    .catch(() => {})
    .then(() => {
      const seconds = endsAt === null ? 0 : Math.round((endsAt - Date.now()) / 1000);
      if (seconds < 1) return;
      return Notifications.scheduleNotificationAsync({
        identifier: REST_ID,
        content: { title: "Koniec przerwy", body, data: { url: "/sport/trwa" }, sound: "default" },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, channelId: CHANNEL },
      });
    })
    .catch(() => {});
}
