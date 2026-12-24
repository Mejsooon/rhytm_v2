import * as Notifications from "expo-notifications";

import { currentAccount, onAccount, startSession } from "~/auth/session";
import { recordAndSend } from "~/data/changes";

import { changeOf, laterMinutes, type PushData } from "./actions";

export const CHANNEL = "reminders";

const answered = new Set<string>();

export const isTap = ({ actionIdentifier }: Notifications.NotificationResponse) => actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER;

// The background task of Android gets the data as text, everything else gets it ready
function dataOf(content: Notifications.NotificationContent): PushData {
  if (content.data) return content.data as PushData;
  const { dataString } = content as { dataString?: string };
  return dataString ? (JSON.parse(dataString) as PushData) : {};
}

// The saved account is enough. The rest of the start asks the server, and the system may stop the app before that ends.
function accountRead(): Promise<void> {
  if (currentAccount().status !== "loading") return Promise.resolve();
  return new Promise((resolve) => {
    const stop = onAccount(() => {
      if (currentAccount().status === "loading") return;
      stop();
      resolve();
    });
    void startSession().catch(() => {});
  });
}

// A button of a notification, also with the app closed. The system may tell about the same one in two ways.
export async function respond(response: Notifications.NotificationResponse): Promise<void> {
  const { identifier, content } = response.notification.request;
  const key = `${identifier}:${response.actionIdentifier}`;
  if (isTap(response) || answered.has(key)) return;
  answered.add(key);

  const data = dataOf(content);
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
    await accountRead();
    // Not saved, so the notification stays and the button works again
    if (!(await recordAndSend(change))) return void answered.delete(key);
  }
  // Android leaves it on the screen
  await Notifications.dismissNotificationAsync(identifier);
}
