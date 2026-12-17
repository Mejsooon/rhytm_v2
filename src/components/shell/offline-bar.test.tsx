import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OfflineBar } from "./offline-bar";

// jsdom does not change navigator.onLine on events, so set it by hand
const onLine = vi.spyOn(navigator, "onLine", "get");

beforeEach(() => {
  vi.useFakeTimers();
  onLine.mockReturnValue(true);
});
afterEach(() => vi.useRealTimers());

describe("OfflineBar", () => {
  it("online: shows nothing; offline: a message; online again: a message that disappears after 4 s", () => {
    render(<OfflineBar />);
    expect(screen.queryByRole("status")).toBeNull();

    onLine.mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByRole("status")).toHaveTextContent("Jesteś offline. Zmiany nie zapiszą się, dopóki nie wróci internet.");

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
