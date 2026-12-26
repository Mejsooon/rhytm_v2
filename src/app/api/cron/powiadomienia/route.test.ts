import { beforeEach, describe, expect, it, vi } from "vitest";

const { sendNotification, setVapidDetails, rpc, createClient } = vi.hoisted(
  () => {
    const rpc = vi.fn();
    return {
      sendNotification: vi.fn(),
      setVapidDetails: vi.fn(),
      rpc,
      createClient: vi.fn(() => ({ rpc })),
    };
  },
);

vi.mock("web-push", () => ({ sendNotification, setVapidDetails }));
vi.mock("@supabase/supabase-js", () => ({ createClient }));

import { POST } from "./route";

const waterHabit = {
  endpoint: "https://fcm.googleapis.com/fcm/send/woda",
  p256dh: "p256-woda",
  auth: "auth-woda",
  kind: "habit",
  title: "rhytm",
  body: "Pora na: Woda",
  tag: "habit-1",
  url: "/nawyki/1",
};
const runBlock = {
  endpoint: "https://fcm.googleapis.com/fcm/send/bieg",
  p256dh: "p256-bieg",
  auth: "auth-bieg",
  kind: "block",
  title: "Za 5 min: Bieg",
  body: "18:00–19:00",
  tag: "block-2-2026-12-02",
  url: "/kalendarz?widok=dzien&data=2026-12-02",
};

function makeRequest(
  body: unknown,
  token: string | null = "sekret",
  authorization: string | null = token === null ? null : `Bearer ${token}`,
) {
  return new Request("http://localhost/api/cron/powiadomienia", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(authorization === null ? {} : { authorization }),
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  process.env.CRON_SECRET = "sekret";
  process.env.VAPID_SUBJECT = "mailto:test@example.com";
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "pub";
  process.env.VAPID_PRIVATE_KEY = "priv";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://localhost:54321";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "publiczny";
  sendNotification.mockResolvedValue({ statusCode: 201 });
  rpc.mockResolvedValue({ data: 1, error: null });
});

describe("POST /api/cron/powiadomienia", () => {
  it("returns 401 for a wrong token and sends nothing", async () => {
    const res = await POST(makeRequest({ notifications: [waterHabit] }, "zly"));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthorized" });
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("sends to phones through Expo, without amounts, and removes a phone that is gone", async () => {
    const phone = { ...runBlock, p256dh: "-", auth: "-" };
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ data: [{ status: "ok", id: "1" }, { status: "error", details: { error: "DeviceNotRegistered" } }] }));
    vi.stubGlobal("fetch", fetch);
    const res = await POST(
      makeRequest({
        notifications: [
          waterHabit,
          { ...phone, endpoint: "ExponentPushToken[aaaaaaaaaaaa]", kind: "renewal", title: "Jutro odnowienie", body: "Netflix · 43,00 zł" },
          { ...phone, endpoint: "ExponentPushToken[bbbbbbbbbbbb]", kind: "limit", title: "Limit przekroczony: Rozrywka", body: "166 z 150 zł w tym miesiącu" },
        ],
      }),
    );
    vi.unstubAllGlobals();
    expect(await res.json()).toEqual({ sent: 2, failed: 1, removed: 1 });
    expect(sendNotification).toHaveBeenCalledTimes(1);
    const sent = String(fetch.mock.calls[0][1].body);
    expect(JSON.parse(sent)[0]).toMatchObject({ to: "ExponentPushToken[aaaaaaaaaaaa]", title: "Jutro odnowienie", body: "Netflix. Możesz jeszcze zrezygnować." });
    expect(sent).not.toMatch(/zł/);
    expect(rpc).toHaveBeenCalledWith("remove_push_subscriptions", { p_secret: "sekret", p_endpoints: ["ExponentPushToken[bbbbbbbbbbbb]"] });
  });

  it("returns 401 for a wrong token of the same length", async () => {
    const res = await POST(makeRequest({ notifications: [waterHabit] }, "sekreT"));
    expect(res.status).toBe(401);
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("returns 401 for the bare secret without the Bearer prefix", async () => {
    const res = await POST(
      makeRequest({ notifications: [waterHabit] }, null, "sekret"),
    );
    expect(res.status).toBe(401);
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("returns 401 for any prefix other than exactly 'Bearer '", async () => {
    const res = await POST(
      makeRequest({ notifications: [waterHabit] }, null, "bearer sekret"),
    );
    expect(res.status).toBe(401);
    const res2 = await POST(
      makeRequest({ notifications: [waterHabit] }, null, "Bearer  sekret"),
    );
    expect(res2.status).toBe(401);
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it.each(["sport", "renewed", "record", "streak", "renewal"])("kind %s is sent like a habit", async (kind) => {
    sendNotification.mockResolvedValue({});
    const res = await POST(makeRequest({ notifications: [{ ...waterHabit, kind }] }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ sent: 1, failed: 0 });
  });

  it("an unknown kind skips only that row (old code, newer database), the rest of the batch goes out", async () => {
    sendNotification.mockResolvedValue({});
    const res = await POST(
      makeRequest({ notifications: [{ ...waterHabit, kind: "x" }, runBlock] }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ sent: 1, failed: 0 });
    expect(sendNotification).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("nieznanym rodzaju"));
  });

  it("returns 401 without the Authorization header", async () => {
    const res = await POST(makeRequest({ notifications: [waterHabit] }, null));
    expect(res.status).toBe(401);
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("returns 401 when CRON_SECRET is not set (also for an empty token)", async () => {
    delete process.env.CRON_SECRET;
    const res = await POST(makeRequest({ notifications: [waterHabit] }, ""));
    expect(res.status).toBe(401);
    const res2 = await POST(makeRequest({ notifications: [waterHabit] }, "sekret"));
    expect(res2.status).toBe(401);
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("returns 500 when the VAPID configuration is missing, and sends nothing", async () => {
    delete process.env.VAPID_PRIVATE_KEY;
    const res = await POST(makeRequest({ notifications: [waterHabit] }));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "vapid not configured" });
    expect(setVapidDetails).not.toHaveBeenCalled();
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("missing VAPID is not revealed without a valid token (401 first)", async () => {
    delete process.env.VAPID_PRIVATE_KEY;
    delete process.env.VAPID_SUBJECT;
    const res = await POST(makeRequest({ notifications: [waterHabit] }, "zly"));
    expect(res.status).toBe(401);
  });

  it("returns 400 for an invalid body", async () => {
    const res = await POST(makeRequest({ notifications: "nie tablica" }));
    expect(res.status).toBe(400);
    const res2 = await POST(makeRequest("{nie json"));
    expect(res2.status).toBe(400);
    const res4 = await POST(makeRequest({ reminders: [waterHabit] }));
    expect(res4.status).toBe(400);
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("an invalid row is skipped and the rest of the batch goes out", async () => {
    for (const invalid of [
      null,
      { ...waterHabit, title: 5 },
      { ...waterHabit, endpoint: "http://fcm.googleapis.com/x" },
      { ...waterHabit, endpoint: "https://x/" + "a".repeat(1000) },
      { ...waterHabit, p256dh: "" },
      { ...waterHabit, url: "/" + "u".repeat(500) },
      { ...waterHabit, kind: "" },
    ]) {
      sendNotification.mockClear();
      const res = await POST(makeRequest({ notifications: [invalid, runBlock] }));
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ sent: 1, failed: 0 });
      expect(sendNotification.mock.calls[0][0].endpoint).toBe(runBlock.endpoint);
    }
  });

  it("too long texts are cut, not rejected", async () => {
    await POST(makeRequest({ notifications: [{ ...waterHabit, title: "t".repeat(400), body: "b".repeat(2000) }] }));
    const payload = JSON.parse(sendNotification.mock.calls[0][1]);
    expect([payload.title.length, payload.body.length]).toEqual([300, 1000]);
  });

  it("a habit reminder has the current name of the app", async () => {
    await POST(makeRequest({ notifications: [waterHabit] }));
    expect(JSON.parse(sendNotification.mock.calls[0][1]).title).toBe("Humaday");
  });

  it("more than 1000 rows all go out", async () => {
    const res = await POST(makeRequest({ notifications: Array.from({ length: 1001 }, () => waterHabit) }));
    expect(await res.json()).toMatchObject({ sent: 1001 });
  });

  it("missing Supabase variables → 500 before sending", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const res = await POST(makeRequest({ notifications: [waterHabit] }));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "supabase not configured" });
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("sends in batches of 50 (the next batch only after the previous one ends)", async () => {
    let inFlight = 0;
    let peak = 0;
    sendNotification.mockImplementation(async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 1));
      inFlight -= 1;
      return { statusCode: 201 };
    });
    const notifications = Array.from({ length: 120 }, (_, i) => ({
      ...waterHabit,
      endpoint: `https://fcm.googleapis.com/fcm/send/${i}`,
    }));

    const res = await POST(makeRequest({ notifications }));

    expect(await res.json()).toEqual({ sent: 120, failed: 0, removed: 0 });
    expect(sendNotification).toHaveBeenCalledTimes(120);
    expect(peak).toBe(50);
  });

  it("a Supabase client exception while removing → a response without removals", async () => {
    sendNotification.mockRejectedValue(
      Object.assign(new Error("gone"), { statusCode: 410 }),
    );
    rpc.mockRejectedValue(new Error("fetch failed"));

    const res = await POST(makeRequest({ notifications: [waterHabit] }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: 0, failed: 1, removed: 0 });
  });

  it("empty list → sends nothing and returns zeros", async () => {
    const res = await POST(makeRequest({ notifications: [] }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: 0, failed: 0, removed: 0 });
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("410 counts as failed and removed, and the rpc gets that endpoint", async () => {
    sendNotification.mockImplementation(async (subscription) => {
      if (subscription.endpoint === runBlock.endpoint) {
        throw Object.assign(new Error("gone"), { statusCode: 410 });
      }
      return { statusCode: 201 };
    });

    const res = await POST(makeRequest({ notifications: [waterHabit, runBlock] }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: 1, failed: 1, removed: 1 });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("remove_push_subscriptions", {
      p_secret: "sekret",
      p_endpoints: [runBlock.endpoint],
    });
  });

  it("the Supabase client is created from the address and the public key, without a session", async () => {
    sendNotification.mockRejectedValue(
      Object.assign(new Error("not found"), { statusCode: 404 }),
    );

    await POST(makeRequest({ notifications: [waterHabit] }));

    expect(createClient).toHaveBeenCalledWith(
      "http://localhost:54321",
      "publiczny",
      expect.objectContaining({
        auth: expect.objectContaining({ persistSession: false }),
      }),
    );
    expect(rpc).toHaveBeenCalledWith("remove_push_subscriptions", {
      p_secret: "sekret",
      p_endpoints: [waterHabit.endpoint],
    });
  });

  it("the same expired endpoint twice → one removal", async () => {
    sendNotification.mockRejectedValue(
      Object.assign(new Error("gone"), { statusCode: 410 }),
    );

    await POST(
      makeRequest({ notifications: [waterHabit, { ...waterHabit, tag: "habit-9" }] }),
    );

    expect(rpc).toHaveBeenCalledWith("remove_push_subscriptions", {
      p_secret: "sekret",
      p_endpoints: [waterHabit.endpoint],
    });
  });

  it("500 from the push service counts as failed but is not removed", async () => {
    sendNotification.mockRejectedValue(
      Object.assign(new Error("boom"), { statusCode: 500 }),
    );

    const res = await POST(makeRequest({ notifications: [waterHabit] }));

    expect(await res.json()).toEqual({ sent: 0, failed: 1, removed: 0 });
    expect(rpc).not.toHaveBeenCalled();
    expect(createClient).not.toHaveBeenCalled();
  });

  it("a removal error does not break the response (removed = 0)", async () => {
    sendNotification.mockRejectedValue(
      Object.assign(new Error("gone"), { statusCode: 410 }),
    );
    rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "unauthorized" } });

    const res = await POST(makeRequest({ notifications: [waterHabit] }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: 0, failed: 1, removed: 0 });
  });

  it("logs contain only the status and the origin (no keys and no endpoint path)", async () => {
    sendNotification.mockRejectedValue(
      Object.assign(new Error("gone"), { statusCode: 410 }),
    );

    await POST(makeRequest({ notifications: [waterHabit] }));

    const logs = vi.mocked(console.error).mock.calls.flat().join(" ");
    expect(logs).toContain("410");
    expect(logs).toContain("https://fcm.googleapis.com");
    expect(logs).not.toContain("/fcm/send/woda");
    expect(logs).not.toContain("p256-woda");
    expect(logs).not.toContain("auth-woda");
    expect(logs).not.toContain("sekret");
  });

  it("sends the payload { title, body, tag, url } with TTL 3600 and a 10 s timeout", async () => {
    const res = await POST(makeRequest({ notifications: [runBlock] }));

    expect(await res.json()).toEqual({ sent: 1, failed: 0, removed: 0 });
    expect(setVapidDetails).toHaveBeenCalledWith(
      "mailto:test@example.com",
      "pub",
      "priv",
    );
    expect(sendNotification).toHaveBeenCalledTimes(1);
    const [subscription, payload, options] = sendNotification.mock.calls[0];
    expect(subscription).toEqual({
      endpoint: runBlock.endpoint,
      keys: { p256dh: "p256-bieg", auth: "auth-bieg" },
    });
    expect(JSON.parse(payload)).toEqual({
      title: "Za 5 min: Bieg",
      body: "18:00–19:00",
      tag: "block-2-2026-12-02",
      url: "/kalendarz?widok=dzien&data=2026-12-02",
    });
    expect(options).toEqual({ TTL: 3600, timeout: 10000 });
    expect(rpc).not.toHaveBeenCalled();
  });
});
