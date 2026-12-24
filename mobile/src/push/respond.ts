import * as Notifications from "expo-notifications";

import { currentAccount, startSession } from "~/auth/session";
import { recordAndSend } from "~/data/changes";

import { changeOf, laterMinutes, type PushData } from "./actions";

export const CHANNEL = "reminders";

const answered = new Set<string>();

export const isTap = ({ actionIdentifier }: Notifications.NotificationResponse) => actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER;

// A button of a notification, also with the app closed. The system may tell about the same one in two ways.
export async function respond(response: Notifications.NotificationResponse): Promise<void> {
  const { identifier, content } = response.notification.request;
  const key = `${identifier}:${response.actionIdentifier}`;
  if (isTap(response) || answered.has(key)) return;
  answered.add(key);

  const data = (content.data ?? {}) as PushData;
  const minutes = laterMinutes(response.actionIdentifier, data);
  if (minutes) {
    // shortcut: asks again also when it was checked off meanwhile in the app; cancel it from data/changes.ts if that annoys
    await Notifications.scheduleNotificationAsync({
      content: { title: content.title, body: content.body, data: { ...data }, categoryIdentifier: data.kind, sound: "default" },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: minutes * 60, channelId: CHANNEL },
    });
  }
  const change = changeOf(response.actionIdentifier, data, content.title ?? "");
  if (change) {
    if (currentAccount().status === "loading") await startSession();
    await recordAndSend(change);
  }
  // Android leaves it on the screen
  await Notifications.dismissNotificationAsync(identifier);
}
