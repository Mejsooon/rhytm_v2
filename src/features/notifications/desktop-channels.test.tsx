import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { DesktopChannels } from "./desktop-channels";

vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
afterEach(() => vi.unstubAllGlobals());

async function show(bridge: object) {
  vi.stubGlobal("rhytmDesktop", bridge);
  await act(async () => void render(<DesktopChannels>{null}</DesktopChannels>));
  return { toggle: screen.getByRole("switch"), test: screen.getByRole("button", { name: "Wyślij testowe" }) };
}

it("turns notifications off and sends a test only while they are on", async () => {
  const setNotifications = vi.fn(async () => {});
  const notify = vi.fn(async () => {});
  const { toggle, test } = await show({ getInfo: async () => ({ notifications: true }), setNotifications, notify });
  expect(toggle).toBeChecked();
  await act(async () => void fireEvent.click(test));
  expect(notify).toHaveBeenCalledOnce();
  await act(async () => void fireEvent.click(toggle));
  expect(setNotifications).toHaveBeenCalledExactlyOnceWith(false);
  expect(toggle).not.toBeChecked();
  expect(test).toBeDisabled();
});

it("goes back when the change is not saved", async () => {
  const { toggle } = await show({ getInfo: async () => ({ notifications: false }), setNotifications: async () => Promise.reject(new Error("x")) });
  await act(async () => void fireEvent.click(toggle));
  expect(toggle).not.toBeChecked();
  expect(screen.getByRole("alert")).toBeInTheDocument();
});

it("asks for a newer program when this one has no notifications", async () => {
  const { toggle, test } = await show({ getInfo: async () => ({ version: "0.3.0", startWithSystem: false }) });
  expect(toggle).toBeDisabled();
  expect(test).toBeDisabled();
  expect(screen.getByText(/nowszą wersję/)).toBeInTheDocument();
});
