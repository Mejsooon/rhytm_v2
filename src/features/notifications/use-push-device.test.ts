import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { savePushDevice, removePushDevice } = vi.hoisted(() => ({
  savePushDevice: vi.fn(),
  removePushDevice: vi.fn(),
}));
vi.mock("./push-actions", () => ({ savePushDevice, removePushDevice }));

import { usePushDevice } from "./use-push-device";

// VAPID public key in base64url without "=" padding; bytes 0..64
const BYTES = Array.from({ length: 65 }, (_, i) => i);
const PUBLIC_KEY = btoa(String.fromCharCode(...BYTES))
  .replace(/\+/g, "-")
  .replace(/\//g, "_")
  .replace(/=+$/, "");

const UA_LINUX =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const UA_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

function subscription(endpoint: string) {
  return {
    endpoint,
    toJSON: () => ({ endpoint, keys: { p256dh: "key-p", auth: "key-a" } }),
    unsubscribe: vi.fn().mockResolvedValue(true),
  };
}

let existing: ReturnType<typeof subscription> | null;
let created: ReturnType<typeof subscription>;
const subscribe = vi.fn();
const getSubscription = vi.fn();
const register = vi.fn();
const getRegistration = vi.fn();
const requestPermission = vi.fn();
let browserPermission: NotificationPermission;
let standalone: boolean;

function setUpBrowser(options: { withoutPush?: boolean; ua?: string } = {}) {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
    options.ua ?? UA_LINUX,
  );
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches: standalone,
  })) as unknown as typeof window.matchMedia;
  if (options.withoutPush) return;

  const registration = { pushManager: { getSubscription, subscribe } };
  getSubscription.mockImplementation(async () => existing);
  subscribe.mockImplementation(async () => created);
  register.mockResolvedValue(registration);
  getRegistration.mockResolvedValue(registration);
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { register, getRegistration, ready: Promise.resolve(registration) },
  });
  Object.defineProperty(window, "PushManager", {
    configurable: true,
    value: class {},
  });
  Object.defineProperty(window, "Notification", {
    configurable: true,
    value: {
      get permission() {
        return browserPermission;
      },
      requestPermission,
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", PUBLIC_KEY);
  existing = null;
  created = subscription("https://fcm.googleapis.com/fcm/send/nowa");
  browserPermission = "default";
  standalone = false;
  requestPermission.mockResolvedValue("granted");
  savePushDevice.mockResolvedValue({ ok: true, id: "id-1" });
  removePushDevice.mockResolvedValue({ ok: true });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  // Some tests check the case without the push API
  Reflect.deleteProperty(navigator, "serviceWorker");
  Reflect.deleteProperty(window, "PushManager");
  Reflect.deleteProperty(window, "Notification");
});

describe("usePushDevice: initial status", () => {
  it("no VAPID key: unconfigured", async () => {
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "");
    setUpBrowser();
    const { result } = renderHook(() => usePushDevice());
    await waitFor(() => expect(result.current.status).toBe("unconfigured"));
    expect(getRegistration).not.toHaveBeenCalled();
  });

  it("no serviceWorker or PushManager: unsupported", async () => {
    setUpBrowser({ withoutPush: true });
    const { result } = renderHook(() => usePushDevice());
    await waitFor(() => expect(result.current.status).toBe("unsupported"));
  });

  it("iPhone outside the home screen: ios-install", async () => {
    setUpBrowser({ ua: UA_IPHONE });
    const { result } = renderHook(() => usePushDevice());
    await waitFor(() => expect(result.current.status).toBe("ios-install"));
  });

  it("iPhone in Safari without PushManager: ios-install, not unsupported", async () => {
    setUpBrowser({ ua: UA_IPHONE, withoutPush: true });
    const { result } = renderHook(() => usePushDevice());
    await waitFor(() => expect(result.current.status).toBe("ios-install"));
  });

  it("iPhone from the home screen (standalone): regular detection", async () => {
    standalone = true;
    setUpBrowser({ ua: UA_IPHONE });
    const { result } = renderHook(() => usePushDevice());
    await waitFor(() => expect(result.current.status).toBe("off"));
  });

  it("permission denied: blocked", async () => {
    browserPermission = "denied";
    setUpBrowser();
    const { result } = renderHook(() => usePushDevice());
    await waitFor(() => expect(result.current.status).toBe("blocked"));
  });

  it("no subscription: off, nothing saved", async () => {
    setUpBrowser();
    const { result } = renderHook(() => usePushDevice());
    await waitFor(() => expect(result.current.status).toBe("off"));
    expect(getRegistration).toHaveBeenCalledWith("/");
    expect(savePushDevice).not.toHaveBeenCalled();
    expect(result.current.endpoint).toBeNull();
  });

  it("existing subscription: on, and the server copy is refreshed", async () => {
    browserPermission = "granted";
    existing = subscription("https://fcm.googleapis.com/fcm/send/stara");
    setUpBrowser();
    const { result } = renderHook(() => usePushDevice());
    await waitFor(() => expect(result.current.status).toBe("on"));
    expect(result.current.endpoint).toBe(
      "https://fcm.googleapis.com/fcm/send/stara",
    );
    expect(savePushDevice).toHaveBeenCalledWith({
      endpoint: "https://fcm.googleapis.com/fcm/send/stara",
      p256dh: "key-p",
      auth: "key-a",
    });
    expect(result.current.error).toBeNull();
  });

  it("existing subscription with a failed refresh: on with an error", async () => {
    browserPermission = "granted";
    existing = subscription("https://fcm.googleapis.com/fcm/send/stara");
    savePushDevice.mockResolvedValue({
      ok: false,
      message: "Nie udało się zapisać urządzenia.",
    });
    setUpBrowser();
    const { result } = renderHook(() => usePushDevice());
    await waitFor(() => expect(result.current.status).toBe("on"));
    expect(result.current.error).toBe("Nie udało się zapisać urządzenia.");
  });

  it("service worker error at start: off", async () => {
    setUpBrowser();
    getRegistration.mockRejectedValue(new Error("SecurityError"));
    const { result } = renderHook(() => usePushDevice());
    await waitFor(() => expect(result.current.status).toBe("off"));
  });
});

describe("usePushDevice: enable()", () => {
  it("registers /sw.js, subscribes with a Uint8Array key and saves the device", async () => {
    setUpBrowser();
    const { result } = renderHook(() => usePushDevice());
    await waitFor(() => expect(result.current.status).toBe("off"));

    await act(() => result.current.enable());

    expect(requestPermission).toHaveBeenCalled();
    expect(register).toHaveBeenCalledWith("/sw.js", {
      scope: "/",
      updateViaCache: "none",
    });
    const options = subscribe.mock.calls[0][0];
    expect(options.userVisibleOnly).toBe(true);
    expect(options.applicationServerKey).toBeInstanceOf(Uint8Array);
    expect(Array.from(options.applicationServerKey)).toEqual(BYTES);
    expect(savePushDevice).toHaveBeenCalledWith({
      endpoint: "https://fcm.googleapis.com/fcm/send/nowa",
      p256dh: "key-p",
      auth: "key-a",
    });
    expect(result.current.status).toBe("on");
    expect(result.current.endpoint).toBe(
      "https://fcm.googleapis.com/fcm/send/nowa",
    );
    expect(result.current.busy).toBe(false);
  });

  it("save error: unsubscribes and shows a message", async () => {
    setUpBrowser();
    savePushDevice.mockResolvedValue({
      ok: false,
      message: "Nie udało się zapisać urządzenia.",
    });
    const { result } = renderHook(() => usePushDevice());
    await waitFor(() => expect(result.current.status).toBe("off"));

    await act(() => result.current.enable());

    expect(created.unsubscribe).toHaveBeenCalled();
    expect(result.current.error).toBe("Nie udało się zapisać urządzenia.");
    expect(result.current.status).toBe("off");
  });

  it("permission refused: blocked without registering", async () => {
    setUpBrowser();
    requestPermission.mockResolvedValue("denied");
    const { result } = renderHook(() => usePushDevice());
    await waitFor(() => expect(result.current.status).toBe("off"));

    await act(() => result.current.enable());

    expect(result.current.status).toBe("blocked");
    expect(register).not.toHaveBeenCalled();
  });

  it("InvalidStateError (subscription with an old VAPID key): unsubscribes the old one and retries", async () => {
    setUpBrowser();
    const { result } = renderHook(() => usePushDevice());
    await waitFor(() => expect(result.current.status).toBe("off"));
    const stale = subscription("https://fcm.googleapis.com/fcm/send/stary-klucz");
    existing = stale;
    subscribe
      .mockRejectedValueOnce(new DOMException("inny klucz", "InvalidStateError"))
      .mockImplementationOnce(async () => created);

    await act(() => result.current.enable());

    expect(stale.unsubscribe).toHaveBeenCalled();
    expect(subscribe).toHaveBeenCalledTimes(2);
    expect(savePushDevice).toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: "https://fcm.googleapis.com/fcm/send/nowa" }),
    );
    expect(result.current.status).toBe("on");
    expect(result.current.error).toBeNull();
  });

  it("InvalidStateError twice: retries only once and shows a message", async () => {
    setUpBrowser();
    const { result } = renderHook(() => usePushDevice());
    await waitFor(() => expect(result.current.status).toBe("off"));
    subscribe.mockRejectedValue(new DOMException("inny klucz", "InvalidStateError"));

    await act(() => result.current.enable());

    expect(subscribe).toHaveBeenCalledTimes(2);
    expect(result.current.error).toBe("Nie udało się włączyć powiadomień.");
    expect(result.current.status).toBe("off");
  });

  it("browser exception: shows a message", async () => {
    setUpBrowser();
    subscribe.mockRejectedValue(new Error("AbortError"));
    const { result } = renderHook(() => usePushDevice());
    await waitFor(() => expect(result.current.status).toBe("off"));

    await act(() => result.current.enable());

    expect(result.current.error).toBe("Nie udało się włączyć powiadomień.");
    expect(result.current.status).toBe("off");
  });
});

describe("usePushDevice: disable()", () => {
  it("deletes the device on the server and unsubscribes", async () => {
    browserPermission = "granted";
    existing = subscription("https://fcm.googleapis.com/fcm/send/stara");
    setUpBrowser();
    const { result } = renderHook(() => usePushDevice());
    await waitFor(() => expect(result.current.status).toBe("on"));

    await act(() => result.current.disable());

    expect(removePushDevice).toHaveBeenCalledWith(
      "https://fcm.googleapis.com/fcm/send/stara",
    );
    expect(existing.unsubscribe).toHaveBeenCalled();
    expect(result.current.status).toBe("off");
    expect(result.current.endpoint).toBeNull();
  });

  it("failed unsubscribe() after the server deletion: off without an error", async () => {
    browserPermission = "granted";
    existing = subscription("https://fcm.googleapis.com/fcm/send/stara");
    existing.unsubscribe.mockRejectedValue(new Error("missing"));
    setUpBrowser();
    const { result } = renderHook(() => usePushDevice());
    await waitFor(() => expect(result.current.status).toBe("on"));

    await act(() => result.current.disable());

    expect(removePushDevice).toHaveBeenCalled();
    expect(result.current.status).toBe("off");
    expect(result.current.error).toBeNull();
  });

  it("deletion error: message, the subscription stays", async () => {
    browserPermission = "granted";
    existing = subscription("https://fcm.googleapis.com/fcm/send/stara");
    removePushDevice.mockResolvedValue({ ok: false });
    setUpBrowser();
    const { result } = renderHook(() => usePushDevice());
    await waitFor(() => expect(result.current.status).toBe("on"));

    await act(() => result.current.disable());

    expect(existing.unsubscribe).not.toHaveBeenCalled();
    expect(result.current.error).toBe("Nie udało się wyłączyć powiadomień.");
    expect(result.current.status).toBe("on");
  });
});
