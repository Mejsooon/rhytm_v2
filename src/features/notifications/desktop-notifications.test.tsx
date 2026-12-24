import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { DesktopNotifications, forgetShownNotifications } from "./desktop-notifications";

type Entry = { id: string; kind: string; title: string; body: string; url: string; created_at: string };

const db = vi.hoisted(() => ({
  user: "u1" as string | null,
  entries: [] as unknown[],
  settings: null as unknown,
  settingsError: null as unknown,
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session: db.user && { user: { id: db.user } } } }) },
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        is: () => query,
        gte: () => query,
        order: async () => ({ data: db.entries, error: null }),
        maybeSingle: async () => (table === "profiles" ? { data: { timezone: "Europe/Warsaw" }, error: null } : { data: db.settings, error: db.settingsError }),
      };
      return query;
    },
  }),
}));

const notify = vi.fn(async () => {});
let send: (command: string) => void;
const check = () => act(async () => send("check-notifications"));
const entry = (id: string, more: Partial<Entry> = {}): Entry => ({ id, kind: "block", title: id, body: "b", url: "/dzis", created_at: new Date().toISOString(), ...more });
const titles = () => (notify.mock.calls as unknown as [{ title: string }][]).map(([shown]) => shown.title);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-15T12:00:00+01:00") });
  localStorage.clear();
  notify.mockClear();
  Object.assign(db, { user: "u1", entries: [], settings: null, settingsError: null });
  vi.stubGlobal("rhytmDesktop", { notify, onCommand: (listener: typeof send) => ((send = listener), () => {}) });
  render(<DesktopNotifications />);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("shows each new entry once, but not the ones from before the first check", async () => {
  db.entries = [entry("old")];
  await check();
  expect(notify).not.toHaveBeenCalled();
  db.entries = [entry("old"), entry("new")];
  await check();
  await check();
  expect(notify).toHaveBeenCalledExactlyOnceWith({ title: "new", body: "b", url: "/dzis" });
});

it("starts over for another account and after turning on", async () => {
  await check();
  db.user = "u2";
  db.entries = [entry("other")];
  await check();
  forgetShownNotifications();
  db.entries = [entry("other"), entry("while-off")];
  await check();
  expect(notify).not.toHaveBeenCalled();
});

it.each([
  ["23:30", ["habit", "flight", "bedtime"]],
  ["06:59", ["habit", "flight", "bedtime"]],
  ["07:00", ["block", "habit", "flight", "bedtime"]],
  ["22:59", ["block", "habit", "flight", "bedtime"]],
])("keeps the quiet hours at %s, except for habits, the flight and bedtime", async (time, expected) => {
  await check();
  vi.setSystemTime(new Date(`2027-01-15T${time}:00+01:00`));
  db.settings = { quiet_enabled: true, quiet_from: "23:00:00", quiet_to: "07:00:00" };
  db.entries = ["block", "habit", "flight", "bedtime"].map((kind) => entry(kind, { kind }));
  await check();
  expect(titles()).toEqual(expected);
});

it("shows a reminder from the end of the quiet hours when they are over, while it is fresh", async () => {
  await check();
  db.settings = { quiet_enabled: true, quiet_from: "23:00:00", quiet_to: "07:00:00" };
  const created_at = "2027-01-15T05:52:00Z";
  db.entries = [entry("ask", { kind: "ask", created_at }), entry("block", { created_at })];
  vi.setSystemTime(new Date("2027-01-15T06:52:30+01:00"));
  await check();
  expect(notify).not.toHaveBeenCalled();
  vi.setSystemTime(new Date("2027-01-15T07:00:00+01:00"));
  await check();
  await check();
  expect(titles()).toEqual(["ask"]);
});

it("leaves an older entry from the quiet hours under the bell after they end", async () => {
  await check();
  vi.setSystemTime(new Date("2027-01-15T07:10:00+01:00"));
  db.settings = { quiet_enabled: true, quiet_from: "23:00:00", quiet_to: "07:00:00" };
  db.entries = [entry("night", { created_at: "2027-01-15T05:50:00Z" })];
  await check();
  expect(notify).not.toHaveBeenCalled();
});

it("tries again when the settings could not be read", async () => {
  await check();
  db.entries = [entry("new")];
  db.settingsError = { message: "x" };
  await check();
  expect(notify).not.toHaveBeenCalled();
  db.settingsError = null;
  await check();
  expect(titles()).toEqual(["new"]);
});

it("does nothing after signing out", async () => {
  await check();
  db.user = null;
  db.entries = [entry("new")];
  await check();
  expect(notify).not.toHaveBeenCalled();
});
