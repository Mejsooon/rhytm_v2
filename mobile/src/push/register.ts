import Constants from "expo-constants";
import { isRunningInExpoGo } from "expo";
import * as Notifications from "expo-notifications";
import { AndroidImportance, IosAuthorizationStatus } from "expo-notifications";
import { useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";

import { accountOwner, currentAccount, onAccount, run } from "~/auth/session";

import { CATEGORIES } from "./actions";
import { CHANNEL } from "./respond";

// Expo Go on Android cannot receive them, and asking there throws
const isPossible = Platform.OS !== "web" && !(Platform.OS === "android" && isRunningInExpoGo());

const isAllowed = ({ granted, ios }: Notifications.NotificationPermissionsStatus) => granted || ios?.status === IosAuthorizationStatus.PROVISIONAL;

export async function canAskForPush(): Promise<boolean> {
  if (!isPossible) return false;
  const status = await Notifications.getPermissionsAsync().catch(() => null);
  return status !== null && !isAllowed(status) && status.canAskAgain;
}

// "off": they can be turned on from here. "blocked": only in the settings of the phone.
export async function pushPermission(): Promise<"allowed" | "off" | "blocked"> {
  if (!isPossible) return "off";
  const status = await Notifications.getPermissionsAsync().catch(() => null);
  if (!status) return "off";
  return isAllowed(status) ? "allowed" : status.canAskAgain ? "off" : "blocked";
}

function phoneName(): string {
  if (Platform.OS !== "android") return "iPhone";
  const { Brand, Model } = Platform.constants;
  return Model.toLowerCase().startsWith(Brand.toLowerCase()) ? Model : `${Brand} ${Model}`;
}

// Without the internet iOS never answers, and everything after it would wait forever
const TOKEN_MS = 15_000;
async function getToken(): Promise<string> {
  const asked = Notifications.getExpoPushTokenAsync({ projectId: Constants.expoConfig?.extra?.eas?.projectId });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error("no push token"));
      // It turns the phone on again, perhaps after the account left
      asked.then(() => (isActive() ? undefined : forgetPhone())).catch(() => {});
    }, TOKEN_MS);
  });
  return Promise.race([asked.then(({ data }) => data), late]).finally(() => clearTimeout(timer));
}

// The account that this phone already gets notifications for
let savedFor: string | null = null;
// By this the settings know which device of the account is this phone
let phoneToken: string | null = null;
const tokenListeners = new Set<() => void>();
const setPhoneToken = (token: string | null) => {
  phoneToken = token;
  tokenListeners.forEach((listener) => listener());
};
const readToken = () => phoneToken;
export const usePhoneToken = () =>
  useSyncExternalStore(
    (listener) => {
      tokenListeners.add(listener);
      return () => void tokenListeners.delete(listener);
    },
    readToken,
    readToken,
  );
// Signing out and in again may not overtake each other
let last: Promise<unknown> = Promise.resolve();
function inTurn<Result>(work: () => Promise<Result>): Promise<Result> {
  const turn = last.then(work, work);
  last = turn.catch(() => {});
  return turn;
}

// Tells the server where to send, if the user agreed. False: tried again when the app comes back.
const registerPhone = () =>
  inTurn(async () => {
    const owner = accountOwner(currentAccount());
    if (!isPossible || !owner || !isActive()) return false;
    if (savedFor === owner) return true;
    // Android shows no question before the first channel exists
    await Notifications.setNotificationChannelAsync(CHANNEL, { name: "Przypomnienia", importance: AndroidImportance.HIGH });
    if (!isAllowed(await Notifications.getPermissionsAsync())) return false;
    await Promise.all(
      Object.entries(CATEGORIES).map(([name, actions]) => Notifications.setNotificationCategoryAsync(name, actions.map(({ id, label }) => ({ identifier: id, buttonTitle: label, options: { opensAppToForeground: false } })))),
    );
    const token = await getToken();
    if (accountOwner(currentAccount()) === owner) setPhoneToken(token);
    const answer = await run("savePhoneDevice", { token, label: phoneName() });
    if (!answer.ok || !("result" in answer) || !answer.result.ok) return false;
    if (accountOwner(currentAccount()) === owner) savedFor = owner;
    return true;
  }).catch(() => false);

const isActive = () => {
  const account = currentAccount();
  return account.status === "in" && account.stage === "active";
};

// "blocked": only the system settings can turn them on
export async function askPermission(): Promise<"allowed" | "refused" | "blocked" | "failed"> {
  if (!isPossible) return "failed";
  try {
    await Notifications.setNotificationChannelAsync(CHANNEL, { name: "Przypomnienia", importance: AndroidImportance.HIGH });
    const before = await Notifications.getPermissionsAsync();
    if (!isAllowed(before)) {
      if (!before.canAskAgain) return "blocked";
      if (!isAllowed(await Notifications.requestPermissionsAsync())) return "refused";
    }
  } catch {
    return "failed";
  }
  return "allowed";
}

export async function askForPush(): Promise<"on" | "refused" | "blocked" | "failed"> {
  const answer = await askPermission();
  if (answer !== "allowed") return answer;
  return (await registerPhone()) ? "on" : "failed";
}

// Nothing of the account that left may show up on this phone, also when the server does not know yet
const forgetPhone = () =>
  inTurn(async () => {
    savedFor = null;
    setPhoneToken(null);
    if (!isPossible) return;
    // Otherwise the library registers this phone again at the next start of the app
    await Notifications.setAutoServerRegistrationEnabledAsync(false).catch(() => {});
    await Promise.allSettled([Notifications.unregisterForNotificationsAsync(), Notifications.cancelAllScheduledNotificationsAsync(), Notifications.dismissAllNotificationsAsync()]);
  });

export function watchPush(): () => void {
  let wasIn = false;
  const follow = () => {
    const { status } = currentAccount();
    if (status === "out" && wasIn) void forgetPhone();
    if (status !== "loading") wasIn = status !== "out";
    if (isActive()) void registerPhone();
  };
  follow();
  const stop = onAccount(follow);
  const app = AppState.addEventListener("change", (state) => {
    if (state === "active") follow();
  });
  return () => {
    stop();
    app.remove();
  };
}
