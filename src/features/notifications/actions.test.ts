import { beforeEach, describe, expect, it, vi } from "vitest";

const { sendNotification, setVapidDetails, revalidatePath, db } = vi.hoisted(
  () => ({
    sendNotification: vi.fn(),
    setVapidDetails: vi.fn(),
    revalidatePath: vi.fn(),
    db: {
      user: { id: "u-1" } as { id: string } | null,
      read: { data: [] as unknown[] | null, error: null as unknown },
      limit: { data: [{ user_id: "u-1" }] as unknown[] | null, error: null as unknown },
      upsertError: null as unknown,
      select: vi.fn(),
      eq: vi.fn(),
      del: vi.fn(),
      in: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
      or: vi.fn(),
      habit: { data: [{ id: "x" }] as unknown[] | null, error: null as unknown },
      habitUpdate: vi.fn(),
      habitEq: vi.fn(),
    },
  }),
);

vi.mock("web-push", () => ({ sendNotification, setVapidDetails }));
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: db.user } }) },
    from: (table: string) => {
      if (table === "notification_settings") {
        return {
          upsert: async (row: unknown, options: unknown) => {
            db.upsert(row, options);
            return { error: db.upsertError };
          },
          update: (patch: unknown) => {
            db.update(patch);
            return {
              eq: (column: string, value: unknown) => {
                db.eq(column, value);
                return {
                  or: (filter: string) => {
                    db.or(filter);
                    return { select: async () => db.limit };
                  },
                };
              },
            };
          },
        };
      }
      if (table === "habits") {
        return {
          update: (patch: unknown) => {
            db.habitUpdate(patch);
            return {
              eq: (column: string, value: unknown) => {
                db.habitEq(column, value);
                return { select: async () => db.habit };
              },
            };
          },
        };
      }
      expect(table).toBe("push_subscriptions");
      return {
        select: (columns: string) => {
          db.select(columns);
          return {
            eq: async (column: string, value: unknown) => {
              db.eq(column, value);
              return db.read;
            },
          };
        },
        delete: () => {
          db.del();
          return {
            in: async (column: string, values: string[]) => {
              db.in(column, values);
              return { error: null };
            },
          };
        },
      };
    },
  }),
}));

import { saveNotificationSettings, sendTestPush, setHabitReminder } from "./actions";

const DESKTOP = {
  endpoint: "https://fcm.googleapis.com/fcm/send/komputer",
  p256dh: "k1",
  auth: "a1",
};
const PHONE = {
  endpoint: "https://web.push.apple.com/telefon",
  p256dh: "k2",
  auth: "a2",
};

describe("sendTestPush", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.VAPID_SUBJECT = "mailto:test@example.com";
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "pub";
    process.env.VAPID_PRIVATE_KEY = "priv";
    db.read = { data: [DESKTOP, PHONE], error: null };
    db.user = { id: "u-1" };
    db.limit = { data: [{ user_id: "u-1" }], error: null };
    db.upsertError = null;
    sendNotification.mockResolvedValue({ statusCode: 201 });
  });

  it("without VAPID keys: friendly message, no read and no send", async () => {
    delete process.env.VAPID_PRIVATE_KEY;
    expect(await sendTestPush()).toEqual({
      ok: false,
      message: "Push nie jest jeszcze skonfigurowany.",
    });
    expect(db.select).not.toHaveBeenCalled();
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("no enabled devices: message", async () => {
    db.read = { data: [], error: null };
    expect(await sendTestPush()).toEqual({
      ok: false,
      message: "Włącz push i co najmniej jedno urządzenie, żeby wysłać test.",
    });
    expect(db.eq).toHaveBeenCalledWith("enabled", true);
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("read error (e.g. old database): message", async () => {
    db.read = { data: null, error: { code: "42P01" } };
    const result = await sendTestPush();
    expect(result.ok).toBe(false);
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("limit: a test within 30 s is refused without sending", async () => {
    db.limit = { data: [], error: null };
    expect(await sendTestPush()).toEqual({
      ok: false,
      message: "Spróbuj ponownie za chwilę.",
    });
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("limit: the marker is set atomically before sending, conditional on the previous test", async () => {
    await sendTestPush();
    expect(db.upsert).toHaveBeenCalledWith(
      { user_id: "u-1" },
      { onConflict: "user_id", ignoreDuplicates: true },
    );
    expect(db.update).toHaveBeenCalledWith({
      last_test_push_at: expect.any(String),
    });
    expect(db.eq).toHaveBeenCalledWith("user_id", "u-1");
    const filter = db.or.mock.calls[0][0] as string;
    expect(filter).toMatch(/^last_test_push_at\.is\.null,last_test_push_at\.lt\./);
    const cutoff = Date.parse(filter.split(".lt.")[1]);
    expect(Math.abs(Date.now() - 30_000 - cutoff)).toBeLessThan(5_000);
    expect(db.update.mock.invocationCallOrder[0]).toBeLessThan(
      sendNotification.mock.invocationCallOrder[0],
    );
  });

  it("having no devices does not use up the limit", async () => {
    db.read = { data: [], error: null };
    await sendTestPush();
    expect(db.update).not.toHaveBeenCalled();
  });

  it("marker write error (e.g. old database): message, nothing sent", async () => {
    db.limit = { data: null, error: { code: "42703" } };
    const result = await sendTestPush();
    expect(result.ok).toBe(false);
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("no session: message, nothing sent", async () => {
    db.user = null;
    const result = await sendTestPush();
    expect(result.ok).toBe(false);
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("two devices: sent 2 with the test payload", async () => {
    expect(await sendTestPush()).toEqual({ ok: true, sent: 2 });
    expect(db.select).toHaveBeenCalledWith("endpoint, p256dh, auth");
    expect(setVapidDetails).toHaveBeenCalledWith(
      "mailto:test@example.com",
      "pub",
      "priv",
    );
    expect(sendNotification).toHaveBeenCalledTimes(2);
    const [subscription, payload, options] = sendNotification.mock.calls[0];
    expect(subscription).toEqual({
      endpoint: DESKTOP.endpoint,
      keys: { p256dh: "k1", auth: "a1" },
    });
    expect(JSON.parse(payload)).toEqual({
      title: "Humaday",
      body: "Powiadomienia działają ✓",
      tag: "test",
      url: "/ustawienia/powiadomienia",
    });
    expect(options).toEqual({ TTL: 3600, timeout: 10000 });
    expect(db.del).not.toHaveBeenCalled();
  });

  it("410 from one device: its own row is deleted, the other one still gets the push", async () => {
    sendNotification.mockImplementation(async (s: { endpoint: string }) => {
      if (s.endpoint === PHONE.endpoint)
        throw Object.assign(new Error("gone"), { statusCode: 410 });
      return { statusCode: 201 };
    });
    expect(await sendTestPush()).toEqual({ ok: true, sent: 1 });
    expect(db.in).toHaveBeenCalledWith("endpoint", [PHONE.endpoint]);
    expect(revalidatePath).toHaveBeenCalledWith("/ustawienia/powiadomienia");
  });

  it("all devices expired: message and deletion", async () => {
    sendNotification.mockRejectedValue(
      Object.assign(new Error("not found"), { statusCode: 404 }),
    );
    expect(await sendTestPush()).toEqual({
      ok: false,
      message:
        "Urządzenia przestały przyjmować powiadomienia. Włącz push ponownie na tym urządzeniu.",
    });
    expect(db.in).toHaveBeenCalledWith("endpoint", [
      DESKTOP.endpoint,
      PHONE.endpoint,
    ]);
  });

  it("push server error (500): message, nothing deleted", async () => {
    sendNotification.mockRejectedValue(
      Object.assign(new Error("boom"), { statusCode: 500 }),
    );
    expect(await sendTestPush()).toEqual({
      ok: false,
      message: "Nie udało się wysłać testowego powiadomienia. Spróbuj ponownie.",
    });
    expect(db.del).not.toHaveBeenCalled();
  });
});

describe("saveNotificationSettings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.user = { id: "u-1" };
    db.upsertError = null;
  });

  it("upserts a field by user_id", async () => {
    expect(await saveNotificationSettings({ renewals_enabled: false })).toEqual({
      ok: true,
    });
    expect(db.upsert).toHaveBeenCalledWith(
      { user_id: "u-1", renewals_enabled: false },
      { onConflict: "user_id" },
    );
    expect(revalidatePath).toHaveBeenCalledWith("/ustawienia/powiadomienia");
  });

  it.each([5, null])("accepts before_block_min = %s", async (v) => {
    expect(await saveNotificationSettings({ before_block_min: v as 5 | null })).toEqual({ ok: true });
    expect(db.upsert).toHaveBeenCalledWith(
      { user_id: "u-1", before_block_min: v },
      { onConflict: "user_id" },
    );
  });

  it("new switches: a boolean passes, text is rejected", async () => {
    expect(await saveNotificationSettings({ sport_enabled: false })).toEqual({ ok: true });
    expect(db.upsert).toHaveBeenCalledWith(
      { user_id: "u-1", sport_enabled: false },
      { onConflict: "user_id" },
    );
    db.upsert.mockClear();
    const result = await saveNotificationSettings({ sport_enabled: "yes" as unknown as boolean });
    expect(result.ok).toBe(false);
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it("before_block_min = 10 is rejected without saving", async () => {
    const result = await saveNotificationSettings({
      before_block_min: 10 as unknown as 5,
    });
    expect(result).toEqual({
      ok: false,
      message: "Nie udało się zapisać. Spróbuj ponownie.",
    });
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it("quiet hours: HH:MM in 5 minute steps", async () => {
    expect(
      await saveNotificationSettings({ quiet_from: "22:30", quiet_to: "06:05" }),
    ).toEqual({ ok: true });
    expect(db.upsert).toHaveBeenCalledWith(
      { user_id: "u-1", quiet_from: "22:30", quiet_to: "06:05" },
      { onConflict: "user_id" },
    );
  });

  it.each(["22:31", "24:00", "7:00", "22:30:00", "ab:cd", ""])(
    "rejects quiet_from \"%s\"",
    async (v) => {
      const result = await saveNotificationSettings({ quiet_from: v });
      expect(result.ok).toBe(false);
      expect(db.upsert).not.toHaveBeenCalled();
    },
  );

  it("equal quiet hours: message, nothing saved", async () => {
    expect(
      await saveNotificationSettings({ quiet_from: "07:00", quiet_to: "07:00" }),
    ).toEqual({
      ok: false,
      message: "Początek i koniec cichej nocy muszą się różnić.",
    });
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it("rejects an unknown field and an empty patch", async () => {
    expect(
      (await saveNotificationSettings({ push_enabled: true } as never)).ok,
    ).toBe(false);
    expect((await saveNotificationSettings({})).ok).toBe(false);
    expect(db.upsert).not.toHaveBeenCalled();
  });

  it("database error: message", async () => {
    db.upsertError = { code: "42501" };
    expect(await saveNotificationSettings({ habits_enabled: true })).toEqual({
      ok: false,
      message: "Nie udało się zapisać. Spróbuj ponownie.",
    });
  });

  it("no session: message, nothing saved", async () => {
    db.user = null;
    expect((await saveNotificationSettings({ habits_enabled: true })).ok).toBe(
      false,
    );
    expect(db.upsert).not.toHaveBeenCalled();
  });
});

describe("setHabitReminder", () => {
  const ID = "7d3f2a4e-1b2c-4d5e-8f90-123456789abc";
  beforeEach(() => {
    vi.clearAllMocks();
    db.habit = { data: [{ id: ID }], error: null };
  });

  it("a time updates remind_at and refreshes Habits", async () => {
    expect(await setHabitReminder(ID, "20:30")).toEqual({ ok: true });
    expect(db.habitUpdate).toHaveBeenCalledWith({ remind_at: "20:30" });
    expect(db.habitEq).toHaveBeenCalledWith("id", ID);
    expect(revalidatePath).toHaveBeenCalledWith("/nawyki");
    expect(revalidatePath).toHaveBeenCalledWith("/ustawienia/powiadomienia");
  });

  it("null turns the reminder off", async () => {
    expect(await setHabitReminder(ID, null)).toEqual({ ok: true });
    expect(db.habitUpdate).toHaveBeenCalledWith({ remind_at: null });
  });

  it.each([
    ["not-a-uuid", "20:30"],
    [ID, "20:31"],
    [ID, "25:00"],
  ])("rejects invalid input (%s, %s) without saving", async (id, time) => {
    expect((await setHabitReminder(id, time)).ok).toBe(false);
    expect(db.habitUpdate).not.toHaveBeenCalled();
  });

  it("no row (someone else’s or deleted): message", async () => {
    db.habit = { data: [], error: null };
    expect(await setHabitReminder(ID, "20:30")).toEqual({
      ok: false,
      message: "Nie znaleziono nawyku.",
    });
  });

  it("database error: message", async () => {
    db.habit = { data: null, error: { code: "x" } };
    expect(await setHabitReminder(ID, "20:30")).toEqual({
      ok: false,
      message: "Nie udało się zapisać. Spróbuj ponownie.",
    });
  });
});
