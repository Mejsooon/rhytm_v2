// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

// public/sw.js runs in a separate context with a fake `self`, without a browser
const SOURCE = readFileSync(join(process.cwd(), "public/sw.js"), "utf8");

type FakeWindow = {
  navigate: ReturnType<typeof vi.fn>;
  focus: ReturnType<typeof vi.fn>;
};

function run(windows: FakeWindow[]) {
  const listeners: Record<string, (e: unknown) => void> = {};
  const self = {
    location: { origin: "https://rhytm.example" },
    addEventListener: (name: string, fn: (e: unknown) => void) => {
      listeners[name] = fn;
    },
    clients: {
      matchAll: vi.fn(async () => windows),
      openWindow: vi.fn(async () => null),
      claim: vi.fn(async () => undefined),
    },
    registration: { showNotification: vi.fn() },
  };
  runInNewContext(SOURCE, { self, URL });

  async function click(url: unknown) {
    let promise: Promise<unknown> = Promise.resolve();
    listeners.notificationclick({
      notification: { close: vi.fn(), data: { url } },
      waitUntil: (p: Promise<unknown>) => {
        promise = p;
      },
    });
    await promise;
  }
  return { self, listeners, click };
}

function fakeWindow(navigate: () => Promise<unknown>): FakeWindow {
  return { navigate: vi.fn(navigate), focus: vi.fn(async () => undefined) };
}

describe("public/sw.js — notificationclick", () => {
  it("same-origin address navigates the open tab and focuses it", async () => {
    const tab = fakeWindow(async () => ({}));
    const { self, click } = run([tab]);
    await click("/nawyki/1?x=1#a");
    expect(tab.navigate).toHaveBeenCalledWith("https://rhytm.example/nawyki/1?x=1#a");
    expect(tab.focus).toHaveBeenCalled();
    expect(self.clients.openWindow).not.toHaveBeenCalled();
  });

  it("foreign address (open redirect) falls back to /dzis", async () => {
    const { self, click } = run([]);
    await click("https://zly.example/phishing");
    expect(self.clients.openWindow).toHaveBeenCalledWith("/dzis");
    await click("//zly.example/x");
    expect(self.clients.openWindow).toHaveBeenLastCalledWith("/dzis");
    await click("javascript:alert(1)");
    expect(self.clients.openWindow).toHaveBeenLastCalledWith("/dzis");
  });

  it("full same-origin address is opened as it is", async () => {
    const { self, click } = run([]);
    await click("https://rhytm.example/kalendarz?widok=dzien&data=2026-12-02");
    expect(self.clients.openWindow).toHaveBeenCalledWith(
      "https://rhytm.example/kalendarz?widok=dzien&data=2026-12-02",
    );
  });

  it("when navigate() rejects (uncontrolled tab), focuses it and opens a new window", async () => {
    const tab = fakeWindow(async () => {
      throw new TypeError("not controlled");
    });
    const { self, click } = run([tab]);
    await click("/strony/1");
    expect(tab.focus).toHaveBeenCalled();
    expect(self.clients.openWindow).toHaveBeenCalledWith("https://rhytm.example/strony/1");
  });

  it("no open tabs opens a new window; no address means /dzis", async () => {
    const { self, click } = run([]);
    await click(undefined);
    expect(self.clients.openWindow).toHaveBeenCalledWith("https://rhytm.example/dzis");
  });

  it("a path that starts with // after normalization stays on this origin", async () => {
    const { self, click } = run([]);
    await click("/.//zly.example/x");
    const opened = (self.clients.openWindow.mock.calls as unknown[][])[0][0] as string;
    expect(new URL(opened, "https://rhytm.example").origin).toBe("https://rhytm.example");
  });

  it("activate claims the open tabs (clients.claim)", async () => {
    const { self, listeners } = run([]);
    let promise: Promise<unknown> = Promise.resolve();
    listeners.activate({
      waitUntil: (p: Promise<unknown>) => {
        promise = p;
      },
    });
    await promise;
    expect(self.clients.claim).toHaveBeenCalled();
  });
});
