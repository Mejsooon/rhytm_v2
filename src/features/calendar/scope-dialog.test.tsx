import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ScopeDialog } from "./scope-dialog";

function renderUi(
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

describe("ScopeDialog", () => {
  it("the title and description from the mockup, 3 RadioGroup cards with descriptions and the sentence about tasks", () => {
    renderUi();
    const dialog = screen.getByRole("dialog", {
      name: "Zapisać zmianę w bloku cyklicznym?",
    });
    expect(dialog).toHaveAccessibleDescription(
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

  it("\"To i następne\" + \"Zapisz\" calls onPick('following')", async () => {
    const { onPick } = renderUi();
    await userEvent.click(screen.getByLabelText(/To i następne/));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(onPick).toHaveBeenCalledWith("following");
  });

  it("Cancel calls onCancel and picks no scope", async () => {
    const { onPick, onCancel } = renderUi();
    await userEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(onCancel).toHaveBeenCalled();
    expect(onPick).not.toHaveBeenCalled();
  });

  it("disableThis disables \"Tylko to wystąpienie\", shows the hint and selects \"To i następne\"", async () => {
    const { onPick } = renderUi({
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

  it("deleting: its own title and a red \"Usuń\" button; an error is shown in the dialog", async () => {
    const { onPick } = renderUi({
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
    const deleteButton = screen.getByRole("button", { name: "Usuń" });
    expect(deleteButton).toHaveAttribute("data-variant", "destructive");
    await userEvent.click(deleteButton);
    expect(onPick).toHaveBeenCalledWith("this");
  });

  it("dragging: \"Przenieść blok cykliczny?\" and \"Przenieś\"", async () => {
    const { onPick } = renderUi({ intent: "move" });
    expect(
      screen.getByRole("dialog", { name: "Przenieść blok cykliczny?" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Przenieś" }));
    expect(onPick).toHaveBeenCalledWith("this");
  });

  it("disableAll and disableFollowing with the same hint: \"Tylko to\" selected, the hint shown once", async () => {
    const hint =
      "Zmiana dnia działa dla tego wystąpienia albo dla całej serii tygodniowej.";
    const { onPick } = renderUi({
      disableFollowing: hint,
      disableAll: hint,
    });
    expect(screen.getByLabelText(/To i następne/)).toBeDisabled();
    expect(screen.getByLabelText(/Wszystkie wystąpienia/)).toBeDisabled();
    expect(screen.getAllByText(hint)).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(onPick).toHaveBeenCalledWith("this");
  });

  it("all options disabled: saving is not available", () => {
    renderUi({ disableThis: "A", disableFollowing: "B", disableAll: "B" });
    expect(screen.getByRole("button", { name: "Zapisz" })).toBeDisabled();
  });
});

