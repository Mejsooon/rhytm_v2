import * as Notifications from "expo-notifications";

import { recordAndSend } from "~/data/changes";

import { respond } from "./respond";

jest.mock("expo-notifications", () => ({ DEFAULT_ACTION_IDENTIFIER: "tap", SchedulableTriggerInputTypes: { TIME_INTERVAL: "timeInterval" }, scheduleNotificationAsync: jest.fn(async () => "next"), dismissNotificationAsync: jest.fn(async () => {}) }));
jest.mock("~/auth/session", () => ({ currentAccount: () => ({ status: "in" }), startSession: jest.fn() }));
jest.mock("~/data/changes", () => ({ recordAndSend: jest.fn(async () => true) }));

const ID = "61000000-0000-0000-0000-00000000000a";
const answer = (identifier: string, actionIdentifier: string) =>
  ({ actionIdentifier, notification: { request: { identifier, content: { title: "Jak poszło: Bieg?", body: "18:00–19:00", data: { kind: "ask", tag: `ask-${ID}:2026-12-02` } } } } }) as unknown as Notifications.NotificationResponse;

test("a button saves once, though the system may tell about it twice, and takes the notification away", async () => {
  await Promise.all([respond(answer("n1", "done")), respond(answer("n1", "done"))]);
  expect(recordAndSend).toHaveBeenCalledTimes(1);
  expect(recordAndSend).toHaveBeenCalledWith(expect.objectContaining({ blockId: ID, to: { status: "done", reason: null } }));
  expect(Notifications.dismissNotificationAsync).toHaveBeenCalledWith("n1");
});

test("asking again later saves nothing and keeps the buttons", async () => {
  jest.mocked(recordAndSend).mockClear();
  await respond(answer("n2", "later"));
  expect(recordAndSend).not.toHaveBeenCalled();
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(expect.objectContaining({ content: expect.objectContaining({ categoryIdentifier: "ask", data: expect.objectContaining({ tag: `ask-${ID}:2026-12-02` }) }), trigger: expect.objectContaining({ seconds: 3600 }) }));
});

test("the background task of Android gets the data as text", async () => {
  jest.mocked(recordAndSend).mockClear();
  const response = answer("n3", "done");
  const { data, ...content } = response.notification.request.content;
  Object.assign(response.notification.request, { content: { ...content, dataString: JSON.stringify(data) } });
  await respond(response);
  expect(recordAndSend).toHaveBeenCalledWith(expect.objectContaining({ blockId: ID }));
});

test("a change that was not kept leaves the notification and its buttons", async () => {
  jest.mocked(Notifications.dismissNotificationAsync).mockClear();
  jest.mocked(recordAndSend).mockClear().mockResolvedValueOnce(false);
  await respond(answer("n4", "done"));
  expect(Notifications.dismissNotificationAsync).not.toHaveBeenCalled();
  await respond(answer("n4", "done"));
  expect(recordAndSend).toHaveBeenCalledTimes(2);
  expect(Notifications.dismissNotificationAsync).toHaveBeenCalledWith("n4");
});
