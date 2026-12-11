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
  it("poza powłoką (root error.tsx): okruszki bez dzwonka i przełącznika paska", () => {
    render(<ServerError error={null} retry={() => {}} />);
    expect(screen.queryByRole("button", { name: /Powiadomienia/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /pasek boczny/ })).toBeNull();
  });

  it("w powłoce ((app)/error.tsx): przełącznik i dzwonek w nagłówku", () => {
    render(
      <SidebarStateProvider initialCollapsed={false}>
        <ServerError error={null} retry={() => {}} />
      </SidebarStateProvider>,
    );
    expect(screen.getByRole("button", { name: "Schowaj pasek boczny" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Powiadomienia/ })).toBeInTheDocument();
  });

  it("„Kopiuj” zapisuje tylko digest do schowka i zmienia tekst na „Skopiowano”", async () => {
    render(<ServerError error={Object.assign(new Error("tajne dane"), { digest: "7f3a-91c2" })} retry={() => {}} />);
    expect(screen.getByText("7f3a-91c2", { exact: false })).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Kopiuj kod błędu" }));
    });
    expect(writeText).toHaveBeenCalledWith("7f3a-91c2");
    expect(screen.getByRole("button", { name: "Kopiuj kod błędu" })).toHaveTextContent("Skopiowano");
  });

  it("gdy schowek odmawia, zamiast „Skopiowano” jest „Nie udało się”", async () => {
    writeText.mockRejectedValueOnce(new Error("odmowa"));
    render(<ServerError error={{ digest: "abc" }} retry={() => {}} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Kopiuj kod błędu" }));
    });
    expect(screen.getByRole("button", { name: "Kopiuj kod błędu" })).toHaveTextContent("Nie udało się");
  });

  it("odmontowanie czyści licznik (bez błędu po 900 ms)", () => {
    const { unmount } = render(<ServerError error={null} retry={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Odśwież" }));
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("bez digestu nie ma pola z kodem", () => {
    render(<ServerError error={new Error("x")} retry={() => {}} />);
    expect(screen.queryByLabelText("Kopiuj kod błędu")).toBeNull();
  });

  it("„Odśwież” woła retry, pokazuje „Sprawdzam…” i po chwili komunikat", () => {
    const retry = vi.fn();
    render(<ServerError error={null} retry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Odśwież" }));
    expect(retry).toHaveBeenCalledTimes(1);
    const sprawdzam = screen.getByRole("button", { name: "Sprawdzam…" });
    expect(sprawdzam).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(sprawdzam);
    expect(retry).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(900);
    });
    expect(screen.getByRole("status")).toHaveTextContent("Nadal nie działa (próba 1). Spróbuj za chwilę.");
  });

  it("druga nieudana próba zwiększa licznik", () => {
    render(<ServerError error={null} retry={() => {}} />);
    for (let i = 0; i < 2; i++) {
      fireEvent.click(screen.getByRole("button", { name: "Odśwież" }));
      act(() => {
        vi.advanceTimersByTime(900);
      });
    }
    expect(screen.getByRole("status")).toHaveTextContent("próba 2");
  });

  it("„Zgłoś błąd” otwiera okno opinii z kodem", () => {
    render(<ServerError error={{ digest: "abc-123" }} retry={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Zgłoś błąd" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("abc-123");
  });

  it("nie obiecuje, że niezapisane zmiany zostają w karcie", () => {
    render(<ServerError error={null} retry={() => {}} />);
    expect(screen.getByText(/mogły przepaść/)).toBeInTheDocument();
    expect(screen.queryByText(/zostają w tej karcie/)).toBeNull();
  });
});
