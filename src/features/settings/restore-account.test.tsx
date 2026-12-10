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

  it("prośba po 03:41 UTC → usunięcie przy purge następnego dnia po 30 dniach", () => {
    render(
      <RestoreAccount
        email="ala@example.com"
        requestedAt="2026-11-24T10:00:00Z"
        timeZone="Europe/Warsaw"
      />,
    );
    expect(screen.getByText("25.12.2026")).toBeInTheDocument();
  });

  it("prośba przed 03:41 UTC → purge tego samego dnia po 30 dniach", () => {
    render(
      <RestoreAccount
        email="ala@example.com"
        requestedAt="2026-11-24T02:00:00Z"
        timeZone="Europe/Warsaw"
      />,
    );
    expect(screen.getByText("24.12.2026")).toBeInTheDocument();
  });

  it("data w strefie z profilu", () => {
    render(
      <RestoreAccount
        email="ala@example.com"
        requestedAt="2026-11-24T10:00:00Z"
        timeZone="Pacific/Kiritimati"
      />,
    );
    // 25.12 03:41 UTC = 25.12 17:41 w UTC+14
    expect(screen.getByText("25.12.2026")).toBeInTheDocument();
  });

  it("niepoprawna data → tekst bez daty", () => {
    render(
      <RestoreAccount email="ala@example.com" requestedAt="" timeZone="UTC" />,
    );
    expect(screen.getByText(/zostanie usunięte na stałe/).textContent).toBe(
      "Konto ala@example.com zostanie usunięte na stałe. Do tego czasu nic nie znika i możesz je przywrócić jednym kliknięciem.",
    );
  });

  it("„Przywróć konto” woła akcję i pokazuje jej błąd", async () => {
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

  it("wyjątek akcji → ogólny komunikat", async () => {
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

  it("NWAccountDeletion: plakietka, tytuł, lista danych z datą DD.MM i przyciski", () => {
    render(
      <RestoreAccount
        email="ala@example.com"
        requestedAt="2026-11-24T10:00:00Z"
        timeZone="Europe/Warsaw"
      />,
    );
    expect(screen.getByText("Zaplanowane usunięcie")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Konto zaplanowane do usunięcia" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/zostanie usunięte na stałe/).textContent,
    ).toBe(
      "Konto ala@example.com zostanie usunięte na stałe 25.12.2026. Do tego czasu nic nie znika i możesz je przywrócić jednym kliknięciem.",
    );
    expect(screen.getByText("Strony, kalendarz, sport, nawyki")).toBeInTheDocument();
    expect(screen.getByText("zachowane do 25.12")).toBeInTheDocument();
    expect(screen.getByText("Sejf z hasłami")).toBeInTheDocument();
    expect(screen.getByText("zachowany do 25.12")).toBeInTheDocument();
    expect(screen.queryByText(/Subskrypcja Pro/)).toBeNull();
    expect(screen.getByRole("button", { name: "Przywróć konto" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Eksport danych/ })).toHaveAttribute(
      "href",
      "/api/eksport",
    );
  });
});
