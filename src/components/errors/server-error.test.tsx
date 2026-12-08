import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/features/notifications/inbox-actions", () => ({ markRead: vi.fn() }));
vi.mock("@/features/help/feedback-dialog", () => ({ FeedbackDialog: () => null }));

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
    expect(screen.getByText(/kod: 7f3a-91c2/)).toBeInTheDocument();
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

  it("telefon: Odśwież tylko woła retry, bez blokady", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const retry = vi.fn();
    render(<ServerError error={null} retry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Odśwież" }));
    fireEvent.click(screen.getByRole("button", { name: "Odśwież" }));
    expect(retry).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it("odmontowanie czyści licznik (bez błędu po 900 ms)", () => {
    const { unmount } = render(<ServerError error={null} retry={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Odśwież" }));
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("bez digestu nie ma pola z kodem", () => {
    render(<ServerError error={new Error("x")} retry={() => {}} />);
    expect(screen.queryByText(/kod:/)).toBeNull();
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

  it("układ web: dwie kolumny i 500 z żółtym podkreśleniem", () => {
    render(<ServerError error={null} retry={() => {}} />);
    expect(screen.getByText("500")).toHaveClass("min-[800px]:text-[96px]");
    expect(screen.queryByText("Status usług")).toBeNull();
  });

  it("bez digestu kontener kodu jest ukryty na telefonie (bez pustego odstępu)", () => {
    render(<ServerError error={new Error("x")} retry={() => {}} />);
    expect(screen.getByRole("status").parentElement).toHaveClass("max-[799px]:hidden");
  });
  it("z digestem kontener kodu jest widoczny na telefonie", () => {
    render(<ServerError error={{ digest: "abc" }} retry={() => {}} />);
    expect(screen.getByRole("status").parentElement).not.toHaveClass("max-[799px]:hidden");
  });
});
