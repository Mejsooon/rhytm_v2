import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { DesktopCard } from "./desktop-card";

afterEach(() => vi.unstubAllGlobals());

async function show(setStartWithSystem: (on: boolean) => Promise<boolean>) {
  vi.stubGlobal("rhytmDesktop", { platform: "win32", getInfo: async () => ({ version: "0.3.0", startWithSystem: false }), setStartWithSystem });
  await act(async () => void render(<DesktopCard nr="06" />));
  return screen.getByRole("switch", { name: "Start z systemem" });
}

it("turns the start with the system on", async () => {
  const save = vi.fn(async (on: boolean) => on);
  const toggle = await show(save);
  expect(toggle).not.toBeChecked();
  await act(async () => void fireEvent.click(toggle));
  expect(save).toHaveBeenCalledExactlyOnceWith(true);
  expect(toggle).toBeChecked();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it.each([["refuses", async () => false], ["fails", async () => Promise.reject(new Error("x"))]])("goes back and says so when the system %s", async (_name, save) => {
  const toggle = await show(save);
  await act(async () => void fireEvent.click(toggle));
  expect(toggle).not.toBeChecked();
  expect(screen.getByRole("alert")).toBeInTheDocument();
});

it("stays off without the bridge of a newer program", async () => {
  await act(async () => void render(<DesktopCard nr="06" />));
  expect(screen.getByRole("switch")).toBeDisabled();
});
