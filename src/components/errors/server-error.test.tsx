import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/features/notifications/inbox-actions", () => ({ markRead: vi.fn() }));
vi.mock("@/features/help/feedback-dialog", () => ({
  FeedbackDialog: ({ code }: { code?: string }) => <div role="dialog">Okno opinii {code}</div>,
}));

import { SidebarStateProvider } from "@/components/shell/sidebar-state";
import { ServerError } from "./server-error";

const writeText = vi.fn().mockResolvedValue(undefined);

beforeEach(() => {
  vi.useFakeTimers();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("ServerError", () => {
  it("outside the shell (root error.tsx): breadcrumbs without the bell and the sidebar toggle", () => {
    render(<ServerError error={null} retry={() => {}} />);
    expect(screen.queryByRole("button", { name: /Powiadomienia/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /pasek boczny/ })).toBeNull();
  });

  it("in the shell ((app)/error.tsx): the toggle and the bell are in the header", () => {
    render(
      <SidebarStateProvider initialCollapsed={false}>
        <ServerError error={null} retry={() => {}} />
      </SidebarStateProvider>,
    );
    expect(screen.getByRole("button", { name: "Schowaj pasek boczny" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Powiadomienia/ })).toBeInTheDocument();
  });

  it("\"Kopiuj\" copies only the digest and changes its text", async () => {
    render(<ServerError error={Object.assign(new Error("tajne dane"), { digest: "7f3a-91c2" })} retry={() => {}} />);
    expect(screen.getByText("7f3a-91c2", { exact: false })).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Kopiuj kod błędu" }));
    });
    expect(writeText).toHaveBeenCalledWith("7f3a-91c2");
    expect(screen.getByRole("button", { name: "Kopiuj kod błędu" })).toHaveTextContent("Skopiowano");
  });

  it("shows a failure text when the clipboard refuses", async () => {
    writeText.mockRejectedValueOnce(new Error("odmowa"));
    render(<ServerError error={{ digest: "abc" }} retry={() => {}} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Kopiuj kod błędu" }));
    });
    expect(screen.getByRole("button", { name: "Kopiuj kod błędu" })).toHaveTextContent("Nie udało się");
  });

  it("unmounting clears the timer (no error after 900 ms)", () => {
    const { unmount } = render(<ServerError error={null} retry={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Odśwież" }));
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("has no code field without a digest", () => {
    render(<ServerError error={new Error("x")} retry={() => {}} />);
    expect(screen.queryByLabelText("Kopiuj kod błędu")).toBeNull();
  });

  it("\"Odśwież\" calls retry, shows progress and then a message", () => {
    const retry = vi.fn();
    render(<ServerError error={null} retry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Odśwież" }));
    expect(retry).toHaveBeenCalledTimes(1);
    const checking = screen.getByRole("button", { name: "Sprawdzam…" });
    expect(checking).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(checking);
    expect(retry).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(900);
    });
    expect(screen.getByRole("status")).toHaveTextContent("Nadal nie działa (próba 1). Spróbuj za chwilę.");
  });

  it("a second failed attempt raises the counter", () => {
    render(<ServerError error={null} retry={() => {}} />);
    for (let i = 0; i < 2; i++) {
      fireEvent.click(screen.getByRole("button", { name: "Odśwież" }));
      act(() => {
        vi.advanceTimersByTime(900);
      });
    }
    expect(screen.getByRole("status")).toHaveTextContent("próba 2");
  });

  it("\"Zgłoś błąd\" opens the feedback dialog with the code", () => {
    render(<ServerError error={{ digest: "abc-123" }} retry={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Zgłoś błąd" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("abc-123");
  });

  it("does not promise that unsaved changes stay in the tab", () => {
    render(<ServerError error={null} retry={() => {}} />);
    expect(screen.getByText(/mogły przepaść/)).toBeInTheDocument();
    expect(screen.queryByText(/zostają w tej karcie/)).toBeNull();
  });
});
