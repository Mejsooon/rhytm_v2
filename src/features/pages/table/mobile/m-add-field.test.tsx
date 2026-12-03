import * as React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { PALETA, type FieldConfig, type FieldType } from "../../fields";
import { stronaTestowa } from "../test-page";
import { MAddField } from "./m-add-field";

type Wejscie = { name: string; type: FieldType; config: FieldConfig };

function arkusz(addField: (input: Wejscie) => Promise<boolean> = vi.fn(async () => true)) {
  const blok = stronaTestowa("books", "Książki", []).blocks.find((b) => b.type === "table")!;
  const api = { fields: blok.fields, addField: vi.fn(addField) };
  const onClose = vi.fn();
  render(<MAddField open api={api} onClose={onClose} />);
  return { api, onClose };
}

const nazwa = () => screen.getByLabelText("Nazwa kolumny");
const dodaj = () => screen.getByRole("button", { name: "Dodaj kolumnę" });

describe("MAddField (MNAddField)", () => {
  it("pusta i zajęta nazwa dają błąd pod polem i nic nie zapisują", async () => {
    const user = userEvent.setup();
    const { api, onClose } = arkusz();
    await user.click(dodaj());
    expect(screen.getByText("Podaj nazwę kolumny.")).toBeInTheDocument();
    expect(nazwa()).toHaveAttribute("aria-invalid", "true");
    // Nazwa pola z szablonu, inną wielkością liter i ze spacjami
    await user.type(nazwa(), "  sTATUS ");
    await user.click(dodaj());
    expect(screen.getByText("Kolumna o tej nazwie już jest.")).toBeInTheDocument();
    expect(api.addField).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    // Pisanie czyści błąd
    await user.type(nazwa(), "x");
    expect(screen.queryByText("Kolumna o tej nazwie już jest.")).not.toBeInTheDocument();
  });

  it.each([
    ["Tekst", "text"],
    ["Liczba", "number"],
    ["Data", "date"],
    ["Ocena", "rating"],
    ["Link", "url"],
  ] as const)("typ %s wysyła type %s", async (etykieta, typ) => {
    const user = userEvent.setup();
    const { api, onClose } = arkusz();
    await user.type(nazwa(), " Gatunek ");
    await user.click(screen.getByRole("button", { name: etykieta }));
    expect(screen.getByRole("button", { name: etykieta })).toHaveAttribute("aria-pressed", "true");
    await user.click(dodaj());
    expect(api.addField).toHaveBeenCalledWith({ name: "Gatunek", type: typ, config: {} });
    expect(onClose).toHaveBeenCalled();
  });

  it("Wybór wysyła opcje w kolejności dodania, z kolorami palety; X usuwa opcję", async () => {
    const user = userEvent.setup();
    const { api } = arkusz();
    await user.type(nazwa(), "Gatunek");
    await user.click(screen.getByRole("button", { name: "Wybór" }));
    for (const o of ["Reportaż", "Biznes", "Fantasy", "reportaż"]) {
      await user.click(screen.getByRole("button", { name: "Dodaj" }));
      await user.type(screen.getByLabelText("Nowa opcja"), `${o}{Enter}`);
    }
    await user.click(screen.getByRole("button", { name: "Usuń opcję Biznes" }));
    await user.click(screen.getByRole("button", { name: "Dodaj" }));
    await user.type(screen.getByLabelText("Nowa opcja"), "IT{Enter}");
    await user.click(dodaj());
    const wejscie = api.addField.mock.calls[0][0];
    expect(wejscie.type).toBe("select");
    expect(wejscie.config.options!.map((o) => o.label)).toEqual(["Reportaż", "Fantasy", "IT"]);
    expect(wejscie.config.options!.map((o) => o.color)).toEqual([PALETA[0], PALETA[1], PALETA[2]]);
    expect(new Set(wejscie.config.options!.map((o) => o.id)).size).toBe(3);
  });

  it("błąd zapisu zostawia arkusz otwarty", async () => {
    const user = userEvent.setup();
    const { api, onClose } = arkusz(async () => false);
    await user.type(nazwa(), "Gatunek");
    await user.click(dodaj());
    expect(api.addField).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(dodaj()).toBeEnabled();
  });

  it("przycisk zablokowany w trakcie zapisu", async () => {
    const user = userEvent.setup();
    let rozwiaz: (v: boolean) => void = () => {};
    const { api, onClose } = arkusz(() => new Promise<boolean>((r) => (rozwiaz = r)));
    await user.type(nazwa(), "Gatunek");
    await user.click(dodaj());
    expect(dodaj()).toBeDisabled();
    await user.click(dodaj());
    expect(api.addField).toHaveBeenCalledTimes(1);
    await React.act(async () => rozwiaz(true));
    expect(onClose).toHaveBeenCalled();
  });
});
