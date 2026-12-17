import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { signOut } = vi.hoisted(() => ({ signOut: vi.fn() }));
vi.mock("./actions", () => ({ signOut }));

import { SignOutForm } from "./sign-out-form";

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc";

function setServiceWorker(subscription: unknown) {
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      getRegistration: vi.fn(async () => ({
        pushManager: { getSubscription: vi.fn(async () => subscription) },
      })),
    },
  });
}

function submit() {
  render(
    <SignOutForm>
      <button type="submit">Wyloguj</button>
    </SignOutForm>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Wyloguj" }));
}

describe("SignOutForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signOut.mockResolvedValue(undefined);
  });
  afterEach(() => {
    // jsdom has no service worker, so it is removed again
    delete (navigator as unknown as Record<string, unknown>).serviceWorker;
  });

  it("with a push subscription calls unsubscribe and adds the endpoint to the action data", async () => {
    const unsubscribe = vi.fn(async () => true);
    setServiceWorker({ endpoint: ENDPOINT, unsubscribe });
    submit();
    await waitFor(() => expect(signOut).toHaveBeenCalled());
    expect(unsubscribe).toHaveBeenCalled();
    const fd = signOut.mock.calls[0][0] as FormData;
    expect(fd.get("push_endpoint")).toBe(ENDPOINT);
  });

  it("a failed unsubscribe does not block signing out", async () => {
    setServiceWorker({
      endpoint: ENDPOINT,
      unsubscribe: vi.fn(async () => {
        throw new Error("x");
      }),
    });
    submit();
    await waitFor(() => expect(signOut).toHaveBeenCalled());
    expect((signOut.mock.calls[0][0] as FormData).get("push_endpoint")).toBe(
      ENDPOINT,
    );
  });

  it("without a service worker signs out without an endpoint", async () => {
    submit();
    await waitFor(() => expect(signOut).toHaveBeenCalled());
    expect((signOut.mock.calls[0][0] as FormData).get("push_endpoint")).toBeNull();
  });

  it("without a subscription signs out without an endpoint", async () => {
    setServiceWorker(null);
    submit();
    await waitFor(() => expect(signOut).toHaveBeenCalled());
    expect((signOut.mock.calls[0][0] as FormData).get("push_endpoint")).toBeNull();
  });
});
