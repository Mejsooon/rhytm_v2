import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, from, revalidatePath, headers } = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  revalidatePath: vi.fn(),
  headers: { ua: "" as string | null },
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc, from }),
}));
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers(headers.ua === null ? {} : { "user-agent": headers.ua }),
}));
vi.mock("next/cache", () => ({ revalidatePath }));

import {
  removePushDevice,
  savePushDevice,
  setDeviceEnabled,
} from "./push-actions";

const UA_CHROME_WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

const DEVICE = {
  endpoint: "https://fcm.googleapis.com/fcm/send/abc",
  p256dh: "key",
  auth: "secret",
};

describe("savePushDevice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    headers.ua = UA_CHROME_WINDOWS;
    rpc.mockResolvedValue({ data: "id-1", error: null });
  });

  it("saves through save_push_subscription with a label from the user-agent header", async () => {
    expect(await savePushDevice(DEVICE)).toEqual({ ok: true, id: "id-1" });
    expect(rpc).toHaveBeenCalledWith("save_push_subscription", {
      p_endpoint: DEVICE.endpoint,
      p_p256dh: "key",
      p_auth: "secret",
      p_label: "Chrome · Windows",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/ustawienia/powiadomienia");
  });

  it("generic label without a user-agent header", async () => {
    headers.ua = null;
    await savePushDevice(DEVICE);
    expect(rpc).toHaveBeenCalledWith(
      "save_push_subscription",
      expect.objectContaining({ p_label: "Przeglądarka · nieznany system" }),
    );
  });

  it.each([
    ["pusty endpoint", { ...DEVICE, endpoint: "" }],
    ["za długi klucz", { ...DEVICE, p256dh: "x".repeat(1001) }],
    ["brak auth", { endpoint: DEVICE.endpoint, p256dh: "k" }],
  ])("validation: %s gives a message without calling the RPC", async (_, input) => {
    expect(
      await savePushDevice(input as typeof DEVICE),
    ).toEqual({ ok: false, message: "Nie udało się zapisać urządzenia." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("RPC error (e.g. unknown push server or old database): message", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: "P0001", message: "invalid subscription" },
    });
    expect(await savePushDevice(DEVICE)).toEqual({
      ok: false,
      message: "Nie udało się zapisać urządzenia.",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("removePushDevice", () => {
  const eq = vi.fn();
  const del = vi.fn(() => ({ eq }));

  beforeEach(() => {
    vi.clearAllMocks();
    from.mockReturnValue({ delete: del });
    eq.mockResolvedValue({ error: null });
  });

  it("deletes the row with the given endpoint", async () => {
    expect(await removePushDevice(DEVICE.endpoint)).toEqual({ ok: true });
    expect(from).toHaveBeenCalledWith("push_subscriptions");
    expect(eq).toHaveBeenCalledWith("endpoint", DEVICE.endpoint);
    expect(revalidatePath).toHaveBeenCalledWith("/ustawienia/powiadomienia");
  });

  it("empty endpoint: ok false without a query", async () => {
    expect(await removePushDevice("")).toEqual({ ok: false });
    expect(from).not.toHaveBeenCalled();
  });

  it("database error: ok false", async () => {
    eq.mockResolvedValue({ error: { message: "brak tabeli" } });
    expect(await removePushDevice(DEVICE.endpoint)).toEqual({ ok: false });
  });
});

describe("setDeviceEnabled", () => {
  const ID = "00000000-0000-4000-8000-000000000001";
  const select = vi.fn();
  const eq = vi.fn(() => ({ select }));
  const update = vi.fn(() => ({ eq }));

  beforeEach(() => {
    vi.clearAllMocks();
    from.mockReturnValue({ update });
    select.mockResolvedValue({ data: [{ id: ID }], error: null });
  });

  it("updates only the enabled column", async () => {
    expect(await setDeviceEnabled(ID, false)).toEqual({ ok: true });
    expect(from).toHaveBeenCalledWith("push_subscriptions");
    expect(update).toHaveBeenCalledWith({ enabled: false });
    expect(eq).toHaveBeenCalledWith("id", ID);
    expect(revalidatePath).toHaveBeenCalledWith("/ustawienia/powiadomienia");
  });

  it("invalid id: message without a query", async () => {
    expect(await setDeviceEnabled("not-a-uuid", true)).toEqual({
      ok: false,
      message: "Nie udało się zapisać. Spróbuj ponownie.",
    });
    expect(from).not.toHaveBeenCalled();
  });

  it("database error: message", async () => {
    select.mockResolvedValue({ data: null, error: { message: "x" } });
    expect(await setDeviceEnabled(ID, true)).toEqual({
      ok: false,
      message: "Nie udało się zapisać. Spróbuj ponownie.",
    });
  });

  it("no row (device deleted): message", async () => {
    select.mockResolvedValue({ data: [], error: null });
    expect(await setDeviceEnabled(ID, true)).toEqual({
      ok: false,
      message: "To urządzenie zostało już usunięte.",
    });
  });
});
