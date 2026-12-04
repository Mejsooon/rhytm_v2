import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OfflineBar } from "./offline-bar";

// jsdom nie zmienia navigator.onLine przy zdarzeniach, więc stan podajemy sami
const onLine = vi.spyOn(navigator, "onLine", "get");

beforeEach(() => {
  vi.useFakeTimers();
  onLine.mockReturnValue(true);
});
afterEach(() => vi.useRealTimers());

describe("OfflineBar", () => {
  it("online: nic nie pokazuje; offline: komunikat; online: „Znów online.” i po 4 s znika", () => {
    render(<OfflineBar />);
    expect(screen.queryByRole("status")).toBeNull();

    onLine.mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByRole("status")).toHaveTextContent("Jesteś offline. Zmiany nie zapiszą się, dopóki nie wróci internet.");
    expect(screen.getByRole("status")).toHaveClass("max-[799px]:hidden");

    onLine.mockReturnValue(true);
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.getByRole("status")).toHaveTextContent("Znów online.");
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(screen.queryByRole("status")).toBeNull();
  });
});
