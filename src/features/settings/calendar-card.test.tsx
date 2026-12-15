import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DOMYSLNE_USTAWIENIA } from "@/features/calendar/settings";
import { saveCalendarSettings } from "@/features/calendar/settings-actions";
import { CalendarSettingsCard } from "./calendar-card";

vi.mock("@/features/calendar/settings-actions", () => ({ saveCalendarSettings: vi.fn() }));
const zapis = vi.mocked(saveCalendarSettings);

describe("CalendarSettingsCard", () => {
  beforeEach(() => zapis.mockReset());

  it("zapisuje zmianę od razu", async () => {
    zapis.mockResolvedValue({ ok: true });
    render(<CalendarSettingsCard settings={DOMYSLNE_USTAWIENIA} />);
    fireEvent.click(screen.getByRole("radio", { name: "Miesiąc" }));
    expect(zapis).toHaveBeenCalledWith({ view: "miesiac" });
    await waitFor(() => expect(within(screen.getByTestId("karta-widok")).getByRole("status")).toHaveTextContent("Zapisano. Domyślny widok kalendarza: miesiąc"));
  });

  it("po błędzie wraca poprzednia wartość", async () => {
    zapis.mockResolvedValue({ ok: false, message: "Nie udało się." });
    render(<CalendarSettingsCard settings={DOMYSLNE_USTAWIENIA} />);
    fireEvent.click(screen.getByRole("switch", { name: "Numery tygodni" }));
    await waitFor(() => expect(within(screen.getByTestId("karta-widok")).getByRole("status")).toHaveTextContent("Nie udało się."));
    expect(screen.getByRole("switch", { name: "Numery tygodni" })).toHaveAttribute("aria-checked", "true");
  });

  it.each([
    ["Odnowienia subskrypcji", { showRenewals: false }],
    ["Daty ze Stron", { showPages: false }],
  ])("przełącznik %s zapisuje swoją warstwę", async (nazwa, patch) => {
    zapis.mockResolvedValue({ ok: true });
    render(<CalendarSettingsCard settings={DOMYSLNE_USTAWIENIA} />);
    fireEvent.click(screen.getByRole("switch", { name: nazwa }));
    expect(zapis).toHaveBeenCalledWith(patch);
    await waitFor(() => expect(screen.getByRole("switch", { name: nazwa })).toHaveAttribute("aria-checked", "false"));
  });

  it("nie ma ustawienia godzin siatki: kalendarz pokazuje całą dobę z przewijaniem", () => {
    render(<CalendarSettingsCard settings={DOMYSLNE_USTAWIENIA} />);
    expect(screen.queryByText("Godziny siatki")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Siatka od" })).not.toBeInTheDocument();
  });

  describe("Potwierdzanie bloków", () => {
    it.each([
      ["Pytaj po końcu bloku", { confirmAsk: false }],
      ["Wieczorne podsumowanie", { eveningSummary: false }],
      ["Rutyny automatycznie", { autoRoutines: false }],
    ])("przełącznik %s zapisuje swoje pole", async (nazwa, patch) => {
      zapis.mockResolvedValue({ ok: true });
      render(<CalendarSettingsCard settings={DOMYSLNE_USTAWIENIA} />);
      fireEvent.click(screen.getByRole("switch", { name: nazwa }));
      expect(zapis).toHaveBeenCalledWith(patch);
      await waitFor(() => expect(screen.getByRole("switch", { name: nazwa })).toHaveAttribute("aria-checked", "false"));
    });

    it("zmiana godziny podsumowania zapisuje minuty", async () => {
      zapis.mockResolvedValue({ ok: true });
      render(<CalendarSettingsCard settings={DOMYSLNE_USTAWIENIA} />);
      fireEvent.click(screen.getByRole("button", { name: "Godzina podsumowania" }));
      fireEvent.click(await screen.findByRole("option", { name: "20:00" }));
      expect(zapis).toHaveBeenCalledWith({ eveningSummaryMin: 1200 });
    });

    it("przy wyłączonym podsumowaniu wybór godziny jest nieaktywny", () => {
      render(<CalendarSettingsCard settings={{ ...DOMYSLNE_USTAWIENIA, eveningSummary: false }} />);
      expect(screen.getByRole("button", { name: "Godzina podsumowania" })).toBeDisabled();
    });

    it("błąd zapisu cofa przełącznik", async () => {
      zapis.mockResolvedValue({ ok: false, message: "Nie udało się." });
      render(<CalendarSettingsCard settings={DOMYSLNE_USTAWIENIA} />);
      fireEvent.click(screen.getByRole("switch", { name: "Rutyny automatycznie" }));
      await waitFor(() =>
        expect(within(screen.getByTestId("karta-potwierdzanie")).getByRole("status")).toHaveTextContent("Nie udało się."),
      );
      expect(screen.getByRole("switch", { name: "Rutyny automatycznie" })).toHaveAttribute("aria-checked", "true");
    });
  });

  it("dwie szybkie zmiany, pierwsza z błędem: cofa tylko swoje pole, druga zostaje", async () => {
    let zwolnij!: (w: { ok: false; message: string }) => void;
    zapis.mockImplementationOnce(() => new Promise((r) => (zwolnij = r))).mockResolvedValue({ ok: true });
    render(<CalendarSettingsCard settings={DOMYSLNE_USTAWIENIA} />);
    fireEvent.click(screen.getByRole("switch", { name: "Pytaj po końcu bloku" }));
    fireEvent.click(screen.getByRole("switch", { name: "Rutyny automatycznie" }));
    await waitFor(() => expect(zapis).toHaveBeenCalledTimes(2));
    await act(async () => zwolnij({ ok: false, message: "Nie udało się." }));
    expect(screen.getByRole("switch", { name: "Pytaj po końcu bloku" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("switch", { name: "Rutyny automatycznie" })).toHaveAttribute("aria-checked", "false");
  });
});
