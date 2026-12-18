import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { restoreAccount } = vi.hoisted(() => ({ restoreAccount: vi.fn() }));
vi.mock("./account-actions", () => ({ restoreAccount }));

import { RestoreAccount } from "./restore-account";

describe("RestoreAccount", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("a request after 03:41 UTC: deletion at the purge of the next day after 30 days", () => {
    render(
      <RestoreAccount
        email="ala@example.com"
        requestedAt="2026-11-24T10:00:00Z"
        timeZone="Europe/Warsaw"
      />,
    );
    expect(screen.getByText("25.12.2026")).toBeInTheDocument();
  });

  it("a request before 03:41 UTC: purge on the same day after 30 days", () => {
    render(
      <RestoreAccount
        email="ala@example.com"
        requestedAt="2026-11-24T02:00:00Z"
        timeZone="Europe/Warsaw"
      />,
    );
    expect(screen.getByText("24.12.2026")).toBeInTheDocument();
  });

  it("the date in the profile's time zone", () => {
    render(
      <RestoreAccount
        email="ala@example.com"
        requestedAt="2026-11-24T10:00:00Z"
        timeZone="Pacific/Kiritimati"
      />,
    );
    // 25.12 03:41 UTC = 25.12 17:41 in UTC+14
    expect(screen.getByText("25.12.2026")).toBeInTheDocument();
  });

  it("a bad date: text without a date", () => {
    render(
      <RestoreAccount email="ala@example.com" requestedAt="" timeZone="UTC" />,
    );
    expect(screen.getByText(/zostanie usunięte na stałe/).textContent).toBe(
      "Konto ala@example.com zostanie usunięte na stałe. Do tego czasu nic nie znika i możesz je przywrócić jednym kliknięciem.",
    );
  });

  it("\"Przywróć konto\" calls the action and shows its error", async () => {
    restoreAccount.mockResolvedValue({
      ok: false,
      message: "Nie udało się przywrócić konta. Spróbuj ponownie.",
    });
    const user = userEvent.setup();
    render(
      <RestoreAccount
        email="ala@example.com"
        requestedAt="2026-11-24T10:00:00Z"
        timeZone="Europe/Warsaw"
      />,
    );
    await user.click(screen.getByRole("button", { name: "Przywróć konto" }));
    expect(restoreAccount).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Nie udało się przywrócić konta. Spróbuj ponownie.",
    );
  });

  it("an action exception gives a general message", async () => {
    restoreAccount.mockRejectedValue(new Error("sieć"));
    const user = userEvent.setup();
    render(
      <RestoreAccount
        email="ala@example.com"
        requestedAt="2026-11-24T10:00:00Z"
        timeZone="Europe/Warsaw"
      />,
    );
    await user.click(screen.getByRole("button", { name: "Przywróć konto" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Nie udało się przywrócić konta. Spróbuj ponownie.",
      ),
    );
  });
});
