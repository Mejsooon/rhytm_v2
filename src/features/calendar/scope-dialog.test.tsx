import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ScopeDialog } from "./scope-dialog";

function wyrenderuj(
  extra: Partial<React.ComponentProps<typeof ScopeDialog>> = {},
) {
  const onPick = vi.fn();
  const onCancel = vi.fn();
  render(
    <ScopeDialog
      subtitle="„rhytm — kod” powtarza się co tydzień · nowa godzina: 11:00–13:30."
      date="2026-11-17"
      timeLabel="10:00–12:30"
      onPick={onPick}
      onCancel={onCancel}
      {...extra}
    />,
  );
  return { onPick, onCancel };
}

describe("ScopeDialog (web)", () => {
  it("tytuł i opis zmiany z makiety, 3 karty RadioGroup z opisami i zdanie o zadaniach", () => {
    wyrenderuj();
    const okno = screen.getByRole("dialog", {
      name: "Zapisać zmianę w bloku cyklicznym?",
    });
    expect(okno).toHaveAccessibleDescription(
      "„rhytm — kod” powtarza się co tydzień · nowa godzina: 11:00–13:30.",
    );
    expect(
      screen.getByRole("radiogroup", { name: "Których wystąpień dotyczy" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Tylko to wystąpienie/ })).toBeChecked();
    expect(screen.getByText("wt. 17 lis")).toBeInTheDocument();
    expect(screen.getByText("od 17 lis w przód")).toBeInTheDocument();
    expect(screen.getByText("także te wcześniejsze")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Zadania z wystąpień, które znikną ze zmienionej serii, zostaną usunięte.",
      ),
    ).toBeInTheDocument();
  });

  it("„To i następne” + „Zapisz” woła onPick('following')", async () => {
    const { onPick } = wyrenderuj();
    await userEvent.click(screen.getByLabelText(/To i następne/));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(onPick).toHaveBeenCalledWith("following");
  });

  it("Anuluj woła onCancel i nie wybiera zakresu", async () => {
    const { onPick, onCancel } = wyrenderuj();
    await userEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(onCancel).toHaveBeenCalled();
    expect(onPick).not.toHaveBeenCalled();
  });

  it("disableThis wyłącza „Tylko to wystąpienie”, pokazuje podpowiedź i wybiera „To i następne”", async () => {
    const { onPick } = wyrenderuj({
      disableThis:
        "Kategoria, notatka i przypomnienie zmieniają się dla całej serii.",
    });
    expect(screen.getByLabelText(/Tylko to wystąpienie/)).toBeDisabled();
    expect(
      screen.getByText(
        "Kategoria, notatka i przypomnienie zmieniają się dla całej serii.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/To i następne/)).toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(onPick).toHaveBeenCalledWith("following");
  });

  it("usuwanie: własny tytuł i czerwony przycisk „Usuń”; błąd widać w oknie", async () => {
    const { onPick } = wyrenderuj({
      intent: "delete",
      error: "Nie udało się zapisać. Spróbuj ponownie.",
    });
    expect(
      screen.getByRole("dialog", { name: "Usunąć blok cykliczny?" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Nie udało się zapisać. Spróbuj ponownie."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Zadania z usuniętych wystąpień zostaną usunięte razem z nimi.",
      ),
    ).toBeInTheDocument();
    const usun = screen.getByRole("button", { name: "Usuń" });
    expect(usun).toHaveAttribute("data-variant", "destructive");
    await userEvent.click(usun);
    expect(onPick).toHaveBeenCalledWith("this");
  });

  it("przeciągnięcie: „Przenieść blok cykliczny?” i „Przenieś”", async () => {
    const { onPick } = wyrenderuj({ intent: "move" });
    expect(
      screen.getByRole("dialog", { name: "Przenieść blok cykliczny?" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Przenieś" }));
    expect(onPick).toHaveBeenCalledWith("this");
  });

  it("disableAll i disableFollowing z tą samą podpowiedzią: wybór „Tylko to”, podpowiedź raz", async () => {
    const podpowiedz =
      "Zmiana dnia działa dla tego wystąpienia albo dla całej serii tygodniowej.";
    const { onPick } = wyrenderuj({
      disableFollowing: podpowiedz,
      disableAll: podpowiedz,
    });
    expect(screen.getByLabelText(/To i następne/)).toBeDisabled();
    expect(screen.getByLabelText(/Wszystkie wystąpienia/)).toBeDisabled();
    expect(screen.getAllByText(podpowiedz)).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(onPick).toHaveBeenCalledWith("this");
  });

  it("wszystkie opcje wyłączone: zapis niedostępny", () => {
    wyrenderuj({ disableThis: "A", disableFollowing: "B", disableAll: "B" });
    expect(screen.getByRole("button", { name: "Zapisz" })).toBeDisabled();
  });
});

describe("ScopeDialog (telefon, CMScopeSheet bez zmian)", () => {
  it("arkusz z dawnym tytułem, opisami i przyciskiem „Zapisz zmianę”", async () => {
    const { onPick } = wyrenderuj({ tel: true, subtitle: "„rhytm — kod” · co tydzień" });
    expect(
      screen.getByRole("dialog", { name: "Zmieniasz blok, który się powtarza" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("wt 17.11 · 10:00–12:30. Inne tygodnie zostają bez zmian."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Anuluj" })).toHaveClass(
      "max-[799px]:border-input",
      "max-[799px]:bg-white",
    );
    await userEvent.click(screen.getByLabelText(/To i następne/));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmianę" }));
    expect(onPick).toHaveBeenCalledWith("following");
  });

  it("usuwanie na telefonie: „Usuwasz blok, który się powtarza”", () => {
    wyrenderuj({ tel: true, intent: "delete" });
    expect(
      screen.getByRole("dialog", { name: "Usuwasz blok, który się powtarza" }),
    ).toBeInTheDocument();
  });
});
