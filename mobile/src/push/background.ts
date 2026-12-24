import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";

import { respond } from "./respond";

const TASK = "notification-buttons";

if (Platform.OS !== "web") {
  Notifications.addNotificationResponseReceivedListener((response) => void respond(response).catch(() => {}));
}

// iOS starts the app in the background and tells the listener above, Android only this task
if (Platform.OS === "android") {
  TaskManager.defineTask<Notifications.NotificationTaskPayload>(TASK, async ({ data }) => {
    if (data && "actionIdentifier" in data) await respond(data).catch(() => {});
  });
  // Expo Go has no background tasks for notifications
  Notifications.registerTaskAsync(TASK).catch(() => {});
}
