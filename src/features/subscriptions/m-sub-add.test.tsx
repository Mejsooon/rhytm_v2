import * as React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { stronaTestowa } from "@/features/pages/table/test-page";
import { MSubAdd } from "./m-sub-add";

const DZIS = "2026-11-15";

function widok() {
  const blok = stronaTestowa("subscriptions", "Subskrypcje", []).blocks.find((b) => b.type === "table")!;
  const pole = (nazwa: string) => blok.fields.find((f) => f.name === nazwa)!;
  const onSave = vi.fn(async () => true);
  const onClose = vi.fn();
  render(<MSubAdd fields={blok.fields} today={DZIS} onClose={onClose} onSave={onSave} />);
  const arkusz = screen.getByRole("dialog", { name: "Nowa subskrypcja" });
  return { pole, onSave, onClose, arkusz };
}

describe("MSubAdd (MNSubAdd)", () => {
  it("układ: Nazwa, Cena z „zł”, Cykl Co miesiąc / Co rok, wiersze odnowienia, kategorii i przypomnienia", () => {
    const { arkusz } = widok();
    expect(within(arkusz).getByLabelText("Nazwa")).toBeInTheDocument();
    expect(within(arkusz).getByLabelText("Cena")).toBeInTheDocument();
    expect(within(arkusz).getByText("zł")).toBeInTheDocument();
    expect(within(arkusz).getByRole("radio", { name: "Co miesiąc" })).toHaveAttribute("aria-checked", "true");
    expect(within(arkusz).getByRole("radio", { name: "Co rok" })).toBeInTheDocument();
    expect(within(arkusz).getByText("Następne odnowienie")).toBeInTheDocument();
    expect(within(arkusz).getByRole("button", { name: "Kategoria: Rozrywka" })).toBeInTheDocument();
    expect(within(arkusz).getByText("Przypomnienie").parentElement).toHaveTextContent("dzień wcześniej");
  });

  it("walidacja nazwy", async () => {
    const user = userEvent.setup();
    const { arkusz, onSave } = widok();
    await user.type(within(arkusz).getByLabelText("Cena"), "10");
    await user.click(within(arkusz).getByRole("button", { name: "Dodaj subskrypcję" }));
    expect(within(arkusz).getByText("Podaj nazwę subskrypcji.")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it.each(["", "1e3", "Infinity", "-5", "0", "0,00", "12,345", "abc"])("walidacja ceny: „%s” to błąd", async (cena) => {
    const user = userEvent.setup();
    const { arkusz, onSave } = widok();
    await user.type(within(arkusz).getByLabelText("Nazwa"), "Netflix");
    if (cena) await user.type(within(arkusz).getByLabelText("Cena"), cena);
    await user.click(within(arkusz).getByRole("button", { name: "Dodaj subskrypcję" }));
    expect(within(arkusz).getByText("Podaj cenę większą od zera, np. 29,99.")).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("zapis: „1 234,50” to 1234,5 zł miesięcznie, pierwsza kategoria, Aktywna = tak; potem zamyka", async () => {
    const user = userEvent.setup();
    const { arkusz, onSave, onClose, pole } = widok();
    await user.type(within(arkusz).getByLabelText("Nazwa"), "  Duolingo  ");
    await user.type(within(arkusz).getByLabelText("Cena"), "1 234,50");
    await user.click(within(arkusz).getByRole("button", { name: "Dodaj subskrypcję" }));
    const rozrywka = pole("Kategoria").config.options!.find((o) => o.label === "Rozrywka")!.id;
    expect(onSave).toHaveBeenCalledWith({
      [pole("Nazwa").id]: "Duolingo",
      [pole("Kwota cykliczna").id]: { amount: 1234.5, cycle: "month" },
      [pole("Kategoria").id]: rozrywka,
      [pole("Aktywna").id]: true,
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("zapis: Co rok i wybrana kategoria z listy", async () => {
    const user = userEvent.setup();
    const { arkusz, onSave, pole } = widok();
    await user.type(within(arkusz).getByLabelText("Nazwa"), "Strava");
    await user.type(within(arkusz).getByLabelText("Cena"), "249.99");
    await user.click(within(arkusz).getByRole("radio", { name: "Co rok" }));
    await user.click(within(arkusz).getByRole("button", { name: "Kategoria: Rozrywka" }));
    await user.click(within(arkusz).getByRole("button", { name: "Sport" }));
    expect(within(arkusz).getByRole("button", { name: "Kategoria: Sport" })).toBeInTheDocument();
    await user.click(within(arkusz).getByRole("button", { name: "Dodaj subskrypcję" }));
    const sport = pole("Kategoria").config.options!.find((o) => o.label === "Sport")!.id;
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        [pole("Kwota cykliczna").id]: { amount: 249.99, cycle: "year" },
        [pole("Kategoria").id]: sport,
      }),
    );
  });

  it("nieudany zapis zostawia arkusz otwarty", async () => {
    const user = userEvent.setup();
    const { arkusz, onSave, onClose } = widok();
    onSave.mockResolvedValueOnce(false);
    await user.type(within(arkusz).getByLabelText("Nazwa"), "Netflix");
    await user.type(within(arkusz).getByLabelText("Cena"), "43");
    await user.click(within(arkusz).getByRole("button", { name: "Dodaj subskrypcję" }));
    expect(onSave).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
