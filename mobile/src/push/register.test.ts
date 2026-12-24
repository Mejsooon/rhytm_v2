import * as Notifications from "expo-notifications";

import { run } from "~/auth/session";

import { watchPush } from "./register";

const allowed = { granted: true, canAskAgain: true };
jest.mock("expo-notifications", () => ({
  IosAuthorizationStatus: { PROVISIONAL: 3 },
  AndroidImportance: { HIGH: 6 },
  setNotificationChannelAsync: jest.fn(async () => null),
  setNotificationCategoryAsync: jest.fn(async () => null),
  getPermissionsAsync: jest.fn(async () => allowed),
  getExpoPushTokenAsync: jest.fn(async () => ({ data: "ExponentPushToken[a]" })),
  setAutoServerRegistrationEnabledAsync: jest.fn(async () => {}),
  unregisterForNotificationsAsync: jest.fn(async () => {}),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => {}),
  dismissAllNotificationsAsync: jest.fn(async () => {}),
}));
jest.mock("~/auth/session", () => {
  let account: { status: string; stage?: string; userId?: string } = { status: "loading" };
  const listeners = new Set<() => void>();
  return {
    run: jest.fn(async () => ({ ok: true, result: { ok: true } })),
    currentAccount: () => account,
    accountOwner: (of: { userId?: string }) => of.userId ?? null,
    onAccount: (listener: () => void) => (listeners.add(listener), () => listeners.delete(listener)),
    setAccount: (next: typeof account) => {
      account = next;
      listeners.forEach((listener) => listener());
    },
  };
});
const { setAccount } = jest.requireMock("~/auth/session") as { setAccount: (account: object) => void };
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

test("the phone is saved once per account, and signing out cuts it off", async () => {
  const stop = watchPush();
  await flush();
  expect(run).not.toHaveBeenCalled();

  setAccount({ status: "in", stage: "active", userId: "u1" });
  setAccount({ status: "in", stage: "active", userId: "u1" });
  await flush();
  expect(run).toHaveBeenCalledTimes(1);
  expect(run).toHaveBeenCalledWith("savePhoneDevice", { token: "ExponentPushToken[a]", label: "iPhone" });

  setAccount({ status: "out" });
  await flush();
  expect(Notifications.setAutoServerRegistrationEnabledAsync).toHaveBeenCalledWith(false);
  expect(Notifications.unregisterForNotificationsAsync).toHaveBeenCalledTimes(1);
  expect(Notifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(1);
  expect(Notifications.dismissAllNotificationsAsync).toHaveBeenCalledTimes(1);

  jest.mocked(run).mockResolvedValueOnce({ ok: false, code: "offline" } as never);
  setAccount({ status: "in", stage: "active", userId: "u2" });
  await flush();
  setAccount({ status: "in", stage: "active", userId: "u2" });
  await flush();
  expect(run).toHaveBeenCalledTimes(3);
  stop();
});

test("a token that never comes does not hold up signing out", async () => {
  jest.useFakeTimers();
  jest.mocked(Notifications.unregisterForNotificationsAsync).mockClear();
  jest.mocked(Notifications.getExpoPushTokenAsync).mockReturnValueOnce(new Promise(() => {}));
  const stop = watchPush();
  setAccount({ status: "in", stage: "active", userId: "u3" });
  await flush();
  setAccount({ status: "out" });
  await flush();
  expect(Notifications.unregisterForNotificationsAsync).not.toHaveBeenCalled();
  jest.advanceTimersByTime(15_000);
  await flush();
  expect(Notifications.unregisterForNotificationsAsync).toHaveBeenCalledTimes(1);
  stop();
  jest.useRealTimers();
});
